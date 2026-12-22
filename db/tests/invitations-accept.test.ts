// Accepting an invitation (app_invitation_accept; decision 0013 §2, §9 "app_invitation_accept
// sırası"): every answer in its order, what is written, the sender's rights asked again, and people
// taken out of the company. Races are in invitations-races.test.ts.
import type pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  addProjectMember,
  extraSession,
  myProjectIds,
  newProject,
  setAccountStatus,
  setProjectMemberActive,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { email, key32 } from './helpers/auth.ts'
import { install } from './helpers/install.ts'
import {
  accountEvent,
  invitationAccept,
  invitationPreview,
  membership,
  registered,
  sent,
  setRoles,
  storedInvitations,
  takeOut,
} from './helpers/invitations.ts'
import type { Accepted, Sent } from './helpers/invitations.ts'
import {
  addSecondOwner,
  endAccountMember,
  newFirm,
  ownerRemove,
  storedEvents,
} from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import {
  ROLES,
  emailOf,
  installedFirm,
  memberOf,
  membershipOperations,
  newParty,
  plainRole,
} from './helpers/people.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})

afterAll(() => teardown([app, owner], db))

let at: Firm
let manager: User
let client: string

beforeEach(async () => {
  at = await installedFirm(app)
  manager = await memberOf(app, owner, at, { roles: ['lead'] })
  client = await newParty(app, at, 'client')
})

const send = (f: Partial<Parameters<typeof sent>[2]> = {}, place = at): Promise<Sent> =>
  sent(owner, place, { partyId: client, ...f })
const accept = (user: User, { h1 }: Sent): Promise<Accepted> =>
  invitationAccept(app, user.token, h1)

/** Everything an acceptance writes, in this project and about this account. */
const stateOf = async (place: Firm = at): Promise<readonly unknown[]> => [
  await storedInvitations(owner, place.projectId),
  await membershipOperations(owner, place.projectId),
  await storedEvents(owner, place.accountId),
  (
    await owner.query('select * from project_member where project_id = $1 order by id', [
      place.projectId,
    ])
  ).rows,
]

const refused = (outcome: string, { id }: Pick<Sent, 'id'>): Accepted => ({
  outcome,
  project_id: null,
  invitation_id: id,
  retry_after_seconds: null,
})
const joined = (outcome: string, invitation: Pick<Sent, 'id'>): Accepted => ({
  ...refused(outcome, invitation),
  project_id: at.projectId,
})

const change = (invitation: Sent, set: string): Promise<unknown> =>
  owner.query(`update invitation set ${set} where id = $1`, [invitation.id])
const WITHDRAWN = 'revoked_at = now(), revoked_by = created_by'

describe('accepted', () => {
  it('a new member with the roles and the party; the invitation closes; one operation', async () => {
    const invitation = await send({ by: manager.id, roles: ['client_qc', 'viewer'] })
    const user = await registered(app, invitation.email.toUpperCase())
    await newProject(app, at.boss, at.accountId)
    expect(await accept(user, invitation)).toEqual(joined('accepted', invitation))
    const row = await membership(owner, at, user)
    expect(row).toMatchObject({
      account_id: at.accountId,
      role_keys: ['client_qc', 'viewer'],
      party_id: client,
      active: true,
      created_by: manager.id,
    })
    const [closed] = await storedInvitations(owner, at.projectId)
    expect(closed).toMatchObject({ accepted_by: user.id, revoked_at: null })
    expect(closed?.accepted_at).toEqual(row?.activated_at)
    const operation = (await membershipOperations(owner, at.projectId)).filter(
      (o) => o.source_ref === `invitation:${invitation.id}`,
    )
    expect(operation).toEqual([
      {
        project_id: at.projectId,
        account_id: at.accountId,
        actor_id: user.id,
        created_by: user.id,
        source_ref: `invitation:${invitation.id}`,
        record_count: 0,
        detail: {
          action: 'invitation_accepted',
          before: null,
          after: { role_keys: ['client_qc', 'viewer'], party_id: client, active: true },
        },
      },
    ])
    // They see this project and not the other one of the account.
    expect(await myProjectIds(app, user.token)).toEqual([at.projectId])
    expect(await storedEvents(owner, at.accountId)).toEqual([])
  })

  it('a former member comes back: the same row, new roles and party, a new beginning', async () => {
    const other = await newParty(app, at, 'main_contractor')
    const user = await memberOf(app, owner, at, {
      roles: ['main_qc'],
      partyId: other,
      active: false,
    })
    await owner.query(
      `update project_member set created_at = now() - interval '1 year',
              activated_at = now() - interval '1 year' where user_id = $1`,
      [user.id],
    )
    const before = await membership(owner, at, user)
    const invitation = await send({ email: await emailOf(owner, user), by: manager.id })
    expect((await accept(user, invitation)).outcome).toBe('accepted')
    const after = await membership(owner, at, user)
    expect(after).toMatchObject({
      id: before?.id,
      created_at: before?.created_at,
      created_by: before?.created_by,
      role_keys: ['viewer'],
      party_id: client,
      active: true,
    })
    expect(Date.now() - Number(after?.activated_at)).toBeLessThan(60_000)
    const operations = await membershipOperations(owner, at.projectId)
    expect(operations.map((o) => o.detail)).toContainEqual({
      action: 'invitation_accepted',
      before: { role_keys: ['main_qc'], party_id: other, active: false },
      after: { role_keys: ['viewer'], party_id: client, active: true },
    })
    // The history of the company account is about owners; nobody was taken back here.
    expect(await storedEvents(owner, at.accountId)).toEqual([])
  })

  it('usable up to expires_at, expired from that very moment on', async () => {
    const user = await registered(app, email('sureli'))
    const address = await emailOf(owner, user)
    await owner.query('begin')
    try {
      // Both ends of the seven days, seen from this transaction's now().
      for (const [expiresIn, state] of [
        ['0 seconds', 'expired'],
        ['0.000001 seconds', 'open'],
        ['7 days', 'open'],
      ] as const) {
        const { id } = await send({ expiresIn })
        const r = await owner.query('select app_invitation_state($1) as s', [id])
        expect(r.rows, expiresIn).toEqual([{ s: state }])
      }
    } finally {
      await owner.query('rollback')
    }
    const late = await send({ email: address, expiresIn: '-0.001 seconds' })
    expect(await accept(user, late)).toEqual(refused('expired', late))
    await change(late, WITHDRAWN)
    const early = await send({ email: address, expiresIn: '1 minute' })
    expect((await accept(user, early)).outcome).toBe('accepted')
  })
})

describe('the same person again, and everybody else', () => {
  it('replayed while they are an active member, used afterwards; nothing more is written', async () => {
    const invitation = await send()
    const user = await registered(app, invitation.email)
    expect((await accept(user, invitation)).outcome).toBe('accepted')
    const before = await stateOf()
    expect(await accept(user, invitation)).toEqual(joined('replayed', invitation))
    expect(await accept(at.boss, invitation)).toEqual(refused('used', invitation))
    expect(await stateOf()).toEqual(before)
    await setProjectMemberActive(owner, at.projectId, user.id, false)
    expect(await accept(user, invitation)).toEqual(refused('used', invitation))
    expect((await membership(owner, at, user))?.active).toBe(false)
  })

  it('email_mismatch: another address, even that of an owner or of the sender', async () => {
    const invitation = await send({ by: manager.id })
    const stranger = await registered(app, `x${invitation.email}`)
    const before = await stateOf()
    for (const user of [stranger, at.boss, manager]) {
      expect(await accept(user, invitation)).toEqual(refused('email_mismatch', invitation))
    }
    expect(await stateOf()).toEqual(before)
  })
})

describe('what the invitation or the project says first', () => {
  it.each([
    ['revoked', WITHDRAWN, '7 days'],
    ['revoked', WITHDRAWN, '-1 day'],
    ['expired', null, '-1 second'],
    ['expired', 'email = null, email_hidden_at = now()', '-1 second'],
    ['used', 'accepted_at = now(), accepted_by = created_by', '-1 day'],
  ])('%s (%s, %s): before the address, as on the page', async (outcome, set, expiresIn) => {
    const invitation = await send({ expiresIn })
    const user = await registered(app, invitation.email)
    const stranger = await registered(app, `x${invitation.email}`)
    if (set !== null) await change(invitation, set)
    const before = await stateOf()
    expect(await accept(user, invitation)).toEqual(refused(outcome, invitation))
    expect(await accept(stranger, invitation)).toEqual(refused(outcome, invitation))
    expect((await invitationPreview(app, invitation.h1)).outcome).toBe(outcome)
    expect(await stateOf()).toEqual(before)
  })

  it('unavailable while the account is not active, project_archived; the link works again after', async () => {
    const invitation = await send()
    const user = await registered(app, invitation.email)
    const other = await registered(app, `x${invitation.email}`)
    const before = await stateOf()
    const answers = async (): Promise<readonly string[]> => [
      (await accept(user, invitation)).outcome,
      (await accept(other, invitation)).outcome,
      (await invitationPreview(app, invitation.h1)).outcome,
    ]
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await answers()).toEqual(['project_archived', 'email_mismatch', 'project_archived'])
    for (const status of ['suspended', 'closed'] as const) {
      await setAccountStatus(owner, at.accountId, status)
      expect(await answers()).toEqual(['unavailable', 'email_mismatch', 'unavailable'])
    }
    expect(await accept(user, invitation)).toEqual(refused('unavailable', invitation))
    await setAccountStatus(owner, at.accountId, 'active')
    await setProjectStatus(owner, at.projectId, 'active')
    expect(await stateOf()).toEqual(before)
    expect((await accept(user, invitation)).outcome).toBe('accepted')
  })

  it('not_authenticated without a valid session', async () => {
    const invitation = await send()
    const closed = await extraSession(owner, at.boss.id, { revoked: true })
    for (const token of [key32(), closed]) {
      expect(await invitationAccept(app, token, invitation.h1)).toEqual({
        outcome: 'not_authenticated',
        project_id: null,
        invitation_id: null,
        retry_after_seconds: null,
      })
    }
  })
})

describe('outdated: the sender could not open it any more', () => {
  /** The invited person is refused, nothing is written, and the page of the link still opens. */
  async function outdated(invitation: Sent, user?: User): Promise<void> {
    const person = user ?? (await registered(app, invitation.email))
    const before = await stateOf()
    expect(await accept(person, invitation)).toEqual(refused('outdated', invitation))
    expect(await stateOf()).toEqual(before)
    expect((await invitationPreview(app, invitation.h1)).outcome).toBe('open')
  }

  it('a manager who left the project or lost the role; asked now, not remembered', async () => {
    const invitation = await send({ by: manager.id })
    const user = await registered(app, invitation.email)
    await setProjectMemberActive(owner, at.projectId, manager.id, false)
    await outdated(invitation, user)
    await addProjectMember(owner, at.projectId, manager.id, ['viewer'])
    await outdated(invitation, user)
    await addProjectMember(owner, at.projectId, manager.id, ['lead'])
    expect((await accept(user, invitation)).outcome).toBe('accepted')
  })

  it('a manager whose role needs a party and who has none, a row from before the rule', async () => {
    const lead = plainRole({ party_kind: 'client', manage_users: true })
    await setRoles(owner, at, { ...ROLES, client_lead: lead })
    const former = await memberOf(app, owner, at, { roles: ['client_lead'] })
    const invitation = await send({ by: former.id })
    const user = await registered(app, invitation.email)
    await outdated(invitation, user)
    await owner.query('update project_member set party_id = $1 where user_id = $2', [
      client,
      former.id,
    ])
    expect((await accept(user, invitation)).outcome).toBe('accepted')
  })

  it('an owner who is none any more; one who still manages the project gives what a manager may', async () => {
    const second = await addSecondOwner(app, owner, at.accountId)
    const plain = await send({ by: second.id })
    const restricted = await send({ by: second.id, roles: ['lead'] })
    await addProjectMember(owner, at.projectId, second.id, ['lead'])
    const removal = await ownerRemove(app, at.boss.token, at.accountId, second.id)
    expect(removal.outcome).toBe('removed')
    await outdated(restricted)
    const user = await registered(app, plain.email)
    expect((await accept(user, plain)).outcome).toBe('accepted')
    const last = await send({ by: second.id })
    await setProjectMemberActive(owner, at.projectId, second.id, false)
    await outdated(last)
  })

  it('a role that left the definition, became a restricted one or got another kind of party', async () => {
    const byOwner = await send({ roles: ['client_qc'] })
    const byManager = await send({ by: manager.id, roles: ['client_qc'] })
    const user = await registered(app, byOwner.email)
    const others = Object.fromEntries(Object.entries(ROLES).filter(([key]) => key !== 'client_qc'))
    await setRoles(owner, at, others)
    await outdated(byOwner, user)
    const forMain = plainRole({ party_kind: 'main_contractor' })
    await setRoles(owner, at, { ...others, client_qc: forMain })
    await outdated(byOwner, user)
    await setRoles(owner, at, { ...others, client_qc: plainRole({ manage_users: true }) })
    await outdated(byManager)
    // An owner may give it whatever it has become.
    expect((await accept(user, byOwner)).outcome).toBe('accepted')
    expect((await membership(owner, at, user))?.role_keys).toEqual(['client_qc'])
  })

  it('a former member the manager may not touch; for an owner it is no obstacle', async () => {
    const lead = await memberOf(app, owner, at, { roles: ['lead'], active: false })
    const address = await emailOf(owner, lead)
    const invitation = await send({ by: manager.id, email: address })
    await outdated(invitation, lead)
    await change(invitation, WITHDRAWN)
    expect((await accept(lead, await send({ email: address }))).outcome).toBe('accepted')
    expect((await membership(owner, at, lead))?.role_keys).toEqual(['viewer'])
  })

  it('not because the person owns the account and has no row here: they accept themselves', async () => {
    const second = await addSecondOwner(app, owner, at.accountId)
    const invitation = await send({ by: manager.id, email: await emailOf(owner, second) })
    expect((await accept(second, invitation)).outcome).toBe('accepted')
  })

  it('a project without a definition', async () => {
    const invitation = await send()
    await owner.query('update project set current_definition_id = null where id = $1', [
      at.projectId,
    ])
    await outdated(invitation)
  })
})

describe('already_member', () => {
  it('with the project; roles, party and the invitation stay as they are', async () => {
    const user = await memberOf(app, owner, at, { roles: ['client_qc'], partyId: client })
    const invitation = await send({ email: await emailOf(owner, user), by: manager.id })
    const before = await stateOf()
    expect(await accept(user, invitation)).toEqual(joined('already_member', invitation))
    expect(await stateOf()).toEqual(before)
  })
})

describe('somebody taken out of the company account', () => {
  it("an owner's invitation takes them back, one event by that owner; then a manager may", async () => {
    const user = await memberOf(app, owner, at, { roles: ['viewer'] })
    const address = await emailOf(owner, user)
    await takeOut(owner, at, user)
    const second = await addSecondOwner(app, owner, at.accountId)
    const byManager = await send({ by: manager.id, email: address })
    const before = await stateOf()
    expect(await accept(user, byManager)).toEqual(refused('outdated', byManager))
    expect(await stateOf()).toEqual(before)
    await change(byManager, WITHDRAWN)

    const byOwner = await send({ by: second.id, email: address })
    expect((await accept(user, byOwner)).outcome).toBe('accepted')
    expect(await storedEvents(owner, at.accountId)).toEqual([
      { user_id: user.id, action: 'person_removed', created_by: at.boss.id },
      { user_id: user.id, action: 'person_restored', created_by: second.id },
    ])
    await setProjectMemberActive(owner, at.projectId, user.id, false)
    const again = await send({ by: manager.id, email: address })
    expect((await accept(user, again)).outcome).toBe('accepted')
    expect(await storedEvents(owner, at.accountId)).toHaveLength(2)
  })

  it("not by a manager's invitation into another project they never were in", async () => {
    const sibling = { ...at, projectId: await newProject(app, at.boss, at.accountId) }
    await install(app, at.boss, sibling, { roles: ROLES })
    const partyId = await newParty(app, sibling, 'client')
    await addProjectMember(owner, sibling.projectId, manager.id, ['lead'])
    const user = await memberOf(app, owner, at, { roles: ['viewer'] })
    await takeOut(owner, at, user)
    const address = await emailOf(owner, user)
    const invitation = await send({ by: manager.id, email: address, partyId }, sibling)
    expect(await accept(user, invitation)).toEqual(refused('outdated', invitation))
    expect(await membership(owner, sibling, user)).toBeUndefined()
  })

  it('another company is not concerned; the last event is the one written last (seq)', async () => {
    const other = await installedFirm(app)
    const partyId = await newParty(app, other, 'client')
    const lead = await memberOf(app, owner, other, { roles: ['lead'] })
    const user = await memberOf(app, owner, at, { roles: ['viewer'] })
    const address = await emailOf(owner, user)
    await takeOut(owner, at, user)
    const elsewhere = await send({ by: lead.id, email: address, partyId }, other)
    expect((await accept(user, elsewhere)).outcome).toBe('accepted')

    // Restored, then removed again by a transaction that began before: the removal counts.
    await accountEvent(owner, at, user, 'person_restored')
    await owner.query(
      `insert into account_member_event (account_id, user_id, action, created_at, created_by)
       values ($1, $2, 'person_removed', now() - interval '1 hour', $3)`,
      [at.accountId, user.id, at.boss.id],
    )
    const invitation = await send({ by: manager.id, email: address })
    expect(await accept(user, invitation)).toEqual(refused('outdated', invitation))
  })

  it('an owner who lost the ownership does not take anybody back', async () => {
    const second = await addSecondOwner(app, owner, at.accountId)
    await addProjectMember(owner, at.projectId, second.id, ['lead'])
    const user = await memberOf(app, owner, at, { roles: ['viewer'] })
    await takeOut(owner, at, user)
    const invitation = await send({ by: second.id, email: await emailOf(owner, user) })
    await endAccountMember(owner, at.accountId, second.id)
    expect(await accept(user, invitation)).toEqual(refused('outdated', invitation))
    expect(await storedEvents(owner, at.accountId)).toHaveLength(1)
  })
})

it('an invitation gives a membership of its project only, none of the account', async () => {
  const other = await newFirm(app)
  const invitation = await send()
  const user = await registered(app, invitation.email)
  expect((await accept(user, invitation)).outcome).toBe('accepted')
  expect(await membership(owner, other, user)).toBeUndefined()
  const r = await owner.query('select 1 from account_member where user_id = $1', [user.id])
  expect(r.rowCount).toBe(0)
})
