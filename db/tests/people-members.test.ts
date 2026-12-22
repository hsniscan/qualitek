// Changing the members of a project (decision 0013 §1, §3, §7, §11): roles and party, taking
// somebody back, taking somebody out, and an owner's own role. The functions run as the application
// role; the owner only prepares and reads. The list is in people-member-list.test.ts, who is refused
// without a lock and the races in people-member-races.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addAccountMember,
  addProjectMember,
  newUserWithSession,
  projectAccess,
  setAccountStatus,
  setProjectMemberActive,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { addSecondOwner, endAccountMember, newFirm, storedEvents } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import {
  installedFirm,
  memberOf,
  membershipOperations,
  newParty,
  peopleLevel,
} from './helpers/people.ts'
import type { StoredOperation } from './helpers/people.ts'
import {
  backdate,
  closeInvitation,
  inviteUser,
  memberDeactivate,
  memberId,
  memberRow,
  memberSet,
  personRemove,
  projectJoin,
  sibling,
  snapshot,
  withdrawn,
  writeEvent,
} from './helpers/people-members.ts'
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

/** A firm with the usual roles, one party of each needed kind and a manager. */
interface Site extends Firm {
  readonly client: string
  readonly sub: string
  readonly manager: User
}

async function site(): Promise<Site> {
  const at = await installedFirm(app)
  return {
    ...at,
    client: await newParty(app, at, 'client'),
    sub: await newParty(app, at, 'subcontractor'),
    manager: await memberOf(app, owner, at, { roles: ['lead'] }),
  }
}

/** The change as somebody makes it who sees the member as they are now. */
async function set(
  caller: User,
  at: Firm,
  person: User,
  roles: readonly string[] | null,
  partyId: string | null = null,
): Promise<string> {
  const { id, active } = await memberRow(owner, at.projectId, person)
  return memberSet(app, caller.token, at.projectId, id, roles, partyId, active)
}

const deactivate = async (caller: User, at: Firm, person: User): Promise<string> =>
  memberDeactivate(app, caller.token, at.projectId, await memberId(owner, at.projectId, person))

/** The operations about a membership of this person, in the order they were written. */
async function operationsOf(at: Firm, person: User): Promise<readonly StoredOperation[]> {
  const ref = `project_member:${await memberId(owner, at.projectId, person)}`
  return (await membershipOperations(owner, at.projectId)).filter((o) => o.source_ref === ref)
}

const membership = (
  role_keys: readonly string[],
  party_id: string | null,
  active: boolean,
): object => ({ role_keys, party_id, active })

describe('app_project_member_set', () => {
  it('an owner and a manager change roles and party: same membership, one operation', async () => {
    const at = await site()
    const person = await memberOf(app, owner, at, { roles: ['viewer'], partyId: at.client })
    await backdate(owner, at.projectId, person)
    const old = await memberRow(owner, at.projectId, person)
    expect(await set(at.boss, at, person, ['viewer', 'client_qc', 'editor'], at.client)).toBe(
      'updated',
    )
    // Stored in byte order; the beginning of the membership stays.
    expect(await memberRow(owner, at.projectId, person)).toEqual({
      ...old,
      role_keys: ['client_qc', 'editor', 'viewer'],
    })
    expect(await operationsOf(at, person)).toEqual([
      {
        project_id: at.projectId,
        account_id: at.accountId,
        actor_id: at.boss.id,
        created_by: at.boss.id,
        source_ref: `project_member:${old.id}`,
        record_count: 0,
        detail: {
          action: 'member_changed',
          before: membership(['viewer'], at.client, true),
          after: membership(['client_qc', 'editor', 'viewer'], at.client, true),
        },
      },
    ])
    const other = await memberOf(app, owner, at, { roles: ['client_qc'], partyId: at.client })
    expect(await set(at.manager, at, other, ['sub_qc'], at.sub)).toBe('updated')
    expect(await memberRow(owner, at.projectId, other)).toMatchObject({
      role_keys: ['sub_qc'],
      party_id: at.sub,
    })
    expect((await operationsOf(at, other)).map((o) => o.actor_id)).toEqual([at.manager.id])
  })

  it('the party alone changes: written and logged like any change', async () => {
    const at = await site()
    const person = await memberOf(app, owner, at, { roles: ['viewer'], partyId: at.client })
    expect(await set(at.manager, at, person, ['viewer'], at.sub)).toBe('updated')
    expect(await memberRow(owner, at.projectId, person)).toMatchObject({ party_id: at.sub })
    expect((await operationsOf(at, person)).map((o) => o.detail)).toEqual([
      {
        action: 'member_changed',
        before: membership(['viewer'], at.client, true),
        after: membership(['viewer'], at.sub, true),
      },
    ])
  })

  it('the same values again: updated, nothing written', async () => {
    const at = await site()
    const person = await memberOf(app, owner, at, { roles: ['client_qc'], partyId: at.client })
    const before = await snapshot(owner, at.accountId)
    expect(await set(at.manager, at, person, ['client_qc'], at.client)).toBe('updated')
    expect(await snapshot(owner, at.accountId)).toEqual(before)
  })

  it('takes an inactive member back: a new beginning in the same row, the old one logged', async () => {
    const at = await site()
    const person = await memberOf(app, owner, at, {
      roles: ['sub_qc'],
      partyId: at.sub,
      active: false,
    })
    await backdate(owner, at.projectId, person)
    const old = await memberRow(owner, at.projectId, person)
    expect(await set(at.manager, at, person, ['client_qc'], at.client)).toBe('updated')
    const now = await memberRow(owner, at.projectId, person)
    expect(now).toMatchObject({
      id: old.id,
      created_at: old.created_at,
      created_by: old.created_by,
      role_keys: ['client_qc'],
      party_id: at.client,
      active: true,
    })
    expect(now.activated_at.getTime()).toBeGreaterThan(old.activated_at.getTime())
    expect(Math.abs(Date.now() - now.activated_at.getTime())).toBeLessThan(10 * 60_000)
    expect((await operationsOf(at, person)).map((o) => o.detail)).toEqual([
      {
        action: 'member_reactivated',
        before: membership(['sub_qc'], at.sub, false),
        after: membership(['client_qc'], at.client, true),
      },
    ])
    expect(await projectAccess(app, person.token, at.projectId)).toMatchObject([
      { is_member: true, role_keys: ['client_qc'] },
    ])
    expect(await storedEvents(owner, at.accountId)).toEqual([])
  })

  it('back with the same roles and party is a new beginning too', async () => {
    const at = await site()
    const person = await memberOf(app, owner, at, {
      roles: ['client_qc'],
      partyId: at.client,
      active: false,
    })
    await backdate(owner, at.projectId, person)
    expect(await set(at.boss, at, person, ['client_qc'], at.client)).toBe('updated')
    const now = await memberRow(owner, at.projectId, person)
    expect(now.active).toBe(true)
    expect(now.activated_at.getUTCFullYear()).toBeGreaterThan(2020)
    expect(await operationsOf(at, person)).toHaveLength(1)
  })

  it.each([true, false])(
    'withdraws the unclosed invitation to the person, not those by them (active: %s)',
    async (active) => {
      const at = await site()
      const person = await memberOf(app, owner, at, {
        roles: ['client_qc'],
        partyId: at.client,
        active,
      })
      const other = await memberOf(app, owner, at)
      const second = await sibling(app, at)
      const elsewhere = await newParty(app, second, 'client')
      const offer = { roles: ['client_qc'], partyId: at.client }
      const mine = await inviteUser(owner, at, person, offer)
      const theirs = await inviteUser(owner, at, other, { ...offer, by: person.id })
      const there = await inviteUser(owner, second, person, { ...offer, partyId: elsewhere })
      // An unchanged membership of an active member withdraws it as well.
      expect(await set(at.manager, at, person, ['client_qc'], at.client)).toBe('updated')
      expect(await withdrawn(owner, mine, theirs, there)).toEqual([true, false, false])
      const logged = (await membershipOperations(owner, at.projectId, second.projectId)).filter(
        (o) => o.detail['action'] === 'invitation_revoked',
      )
      expect(logged.map((o) => [o.source_ref, o.actor_id])).toEqual([
        [`invitation:${mine}`, at.manager.id],
      ])
    },
  )

  it('an expired offer of a restricted role does not stop a manager and is withdrawn', async () => {
    const at = await site()
    const person = await memberOf(app, owner, at, { roles: ['client_qc'], active: false })
    const id = await inviteUser(owner, at, person, {
      roles: ['lead'],
      partyId: at.client,
      expiresIn: '-1 second',
    })
    expect(await set(at.manager, at, person, ['client_qc'], at.client)).toBe('updated')
    expect(await withdrawn(owner, id)).toEqual([true])
  })

  it.each([
    ['taken for active, but taken out since', false],
    ['taken for inactive, but taken back since', true],
  ])('state_changed for a member %s: nothing is written', async (_label, active) => {
    const at = await site()
    const { projectId, client } = at
    const person = await memberOf(app, owner, at, {
      roles: ['viewer'],
      partyId: client,
      active,
    })
    const invitation = await inviteUser(owner, at, person, { roles: ['viewer'], partyId: client })
    const id = await memberId(owner, projectId, person)
    const before = await snapshot(owner, at.accountId)
    const change = (caller: User, roles: readonly string[], seen: boolean): Promise<string> =>
      memberSet(app, caller.token, projectId, id, roles, client, seen)
    for (const caller of [at.boss, at.manager]) {
      expect(await change(caller, ['client_qc'], !active)).toBe('state_changed')
      expect(await change(caller, ['viewer'], !active)).toBe('state_changed')
      // Before the roles are looked at.
      expect(await change(caller, ['no_such_role'], !active)).toBe('state_changed')
    }
    expect(await withdrawn(owner, invitation)).toEqual([false])
    expect(await snapshot(owner, at.accountId)).toEqual(before)
    expect(await change(at.manager, ['client_qc'], active)).toBe('updated')
  })

  it('the state is told only to somebody who may change the member', async () => {
    const at = await site()
    const { projectId, client } = at
    const plain = await memberOf(app, owner, at, { roles: ['viewer'] })
    const lead = await memberOf(app, owner, at, { roles: ['lead'] })
    const gone = await memberOf(app, owner, at, { roles: ['viewer'], active: false })
    await writeEvent(owner, at, gone, 'person_removed')
    const stranger = await newUserWithSession(app)
    const wrong = async (caller: User, person: User): Promise<string> => {
      const { id, active } = await memberRow(owner, projectId, person)
      return memberSet(app, caller.token, projectId, id, ['viewer'], client, !active)
    }
    expect(await wrong(stranger, plain)).toBe('not_found')
    expect(await wrong(plain, lead)).toBe('forbidden')
    expect(await wrong(at.manager, lead)).toBe('forbidden')
    expect(await wrong(at.manager, gone)).toBe('person_removed')
    expect(await wrong(at.boss, gone)).toBe('state_changed')
    await setProjectStatus(owner, projectId, 'archived')
    expect(await wrong(at.boss, plain)).toBe('project_archived')
  })

  it('what the roles and the party must satisfy is asked of app_role_check', async () => {
    const at = await site()
    const other = await site()
    const person = await memberOf(app, owner, at, { roles: ['client_qc'], partyId: at.client })
    const before = await snapshot(owner, at.accountId)
    for (const [label, caller, roles, partyId, outcome] of [
      ['no roles', at.boss, [], at.client, 'role_unknown'],
      ['null', at.boss, null, at.client, 'role_unknown'],
      ['a role nobody has', at.boss, ['no_such_role'], at.client, 'role_unknown'],
      ['the same role twice', at.boss, ['viewer', 'viewer'], at.client, 'role_unknown'],
      ['a restricted role from a manager', at.manager, ['lead'], at.client, 'role_not_allowed'],
      ['no party', at.boss, ['main_qc'], null, 'party_required'],
      ['no party from a manager', at.manager, ['client_qc'], null, 'party_required'],
      ['no such party', at.boss, ['client_qc'], randomUUID(), 'party_unknown'],
      ["another project's party", at.boss, ['client_qc'], other.client, 'party_unknown'],
      ['a role for another kind', at.manager, ['sub_qc'], at.client, 'party_mismatch'],
    ] as const) {
      expect(await set(caller, at, person, roles, partyId), label).toBe(outcome)
    }
    expect(await snapshot(owner, at.accountId)).toEqual(before)
  })

  it('only an active owner of the account may be without a party, and only with such roles', async () => {
    const at = await site()
    const second = await addSecondOwner(app, owner, at.accountId)
    await addProjectMember(owner, at.projectId, second.id, ['viewer'])
    for (const person of [at.boss, second]) {
      expect(await set(at.boss, at, person, ['lead', 'main_qc'])).toBe('updated')
      const row = await memberRow(owner, at.projectId, person)
      expect(row).toMatchObject({ role_keys: ['lead', 'main_qc'], party_id: null })
      for (const roles of [['client_qc'], ['lead', 'client_qc'], ['sub_qc']]) {
        expect(await set(at.boss, at, person, roles), roles.join()).toBe('party_required')
      }
      expect(await memberRow(owner, at.projectId, person)).toEqual(row)
      expect(await set(at.boss, at, person, ['lead', 'client_qc'], at.client)).toBe('updated')
      expect(await memberRow(owner, at.projectId, person)).toMatchObject({ party_id: at.client })
      // The party cannot be taken away again while the role stays.
      expect(await set(at.boss, at, person, ['lead', 'client_qc'])).toBe('party_required')
      expect(await set(at.boss, at, person, ['lead'])).toBe('updated')
      expect(await memberRow(owner, at.projectId, person)).toMatchObject({ party_id: null })
    }
    await endAccountMember(owner, at.accountId, second.id)
    expect(await set(at.boss, at, second, ['viewer'])).toBe('party_required')
  })

  it('a row without a party from before the rule stays; its next change asks for the party', async () => {
    const at = await site()
    await owner.query(
      `update project_member set role_keys = array['client_qc'] where project_id = $1 and user_id = $2`,
      [at.projectId, at.boss.id],
    )
    const before = await snapshot(owner, at.accountId)
    // The same values again are a change like any other: nothing keeps the row as it was.
    expect(await set(at.boss, at, at.boss, ['client_qc'])).toBe('party_required')
    expect(await set(at.boss, at, at.boss, ['client_qc', 'viewer'])).toBe('party_required')
    expect(await snapshot(owner, at.accountId)).toEqual(before)
    expect(await set(at.boss, at, at.boss, ['client_qc'], at.client)).toBe('updated')
    expect((await operationsOf(at, at.boss)).at(-1)?.detail).toEqual({
      action: 'member_changed',
      before: membership(['client_qc'], null, true),
      after: membership(['client_qc'], at.client, true),
    })
  })

  it('an owner gives, takes and keeps restricted roles, their own too', async () => {
    const at = await site()
    const person = await memberOf(app, owner, at, { roles: ['client_qc'], partyId: at.client })
    expect(await set(at.boss, at, person, ['lead'], at.client)).toBe('updated')
    expect(await peopleLevel(app, person.token, at.projectId)).toBe('manager')
    expect(await set(at.boss, at, person, ['client_qc'], at.client)).toBe('updated')
    expect(await peopleLevel(app, person.token, at.projectId)).toBeNull()
    expect(await set(at.boss, at, at.boss, ['viewer'])).toBe('updated')
    expect(await peopleLevel(app, at.boss.token, at.projectId)).toBe('owner')
  })

  it("not_found: no such member, or another project's; nothing changes there", async () => {
    const at = await site()
    const [second, other] = [await sibling(app, at), await site()]
    const near = await memberOf(app, owner, second, { roles: ['viewer'] })
    const far = await memberOf(app, owner, other, { roles: ['viewer'] })
    const before = await snapshot(owner, at.accountId, other.accountId)
    for (const id of [
      randomUUID(),
      at.boss.id,
      await memberId(owner, second.projectId, near),
      await memberId(owner, other.projectId, far),
    ]) {
      const { projectId, client } = at
      expect(await memberSet(app, at.boss.token, projectId, id, ['viewer'], client)).toBe(
        'not_found',
      )
      expect(await memberDeactivate(app, at.boss.token, projectId, id)).toBe('not_found')
    }
    expect(await snapshot(owner, at.accountId, other.accountId)).toEqual(before)
  })

  it('project_archived and setup_pending, with nothing written', async () => {
    const at = await site()
    const person = await memberOf(app, owner, at, { roles: ['viewer'], active: false })
    await setProjectStatus(owner, at.projectId, 'archived')
    const empty = await newFirm(app)
    const early = await memberOf(app, owner, empty, { active: false })
    const before = await snapshot(owner, at.accountId, empty.accountId)
    expect(await set(at.boss, at, person, ['viewer'], at.client)).toBe('project_archived')
    expect(await set(empty.boss, empty, early, ['viewer'])).toBe('setup_pending')
    expect(await snapshot(owner, at.accountId, empty.accountId)).toEqual(before)
  })
})

describe('whom a manager may not change, by roles or by taking them out', () => {
  let at: Site
  beforeAll(async () => {
    at = await site()
  })

  /** What the manager gets for both changes; nothing may be written. */
  async function answers(person: User): Promise<readonly string[]> {
    const before = await snapshot(owner, at.accountId)
    const found = [
      await set(at.manager, at, person, ['client_qc'], at.client),
      await deactivate(at.manager, at, person),
    ]
    expect(await snapshot(owner, at.accountId)).toEqual(before)
    return found
  }

  it('themselves', async () => {
    expect(await answers(at.manager)).toEqual(['forbidden', 'forbidden'])
  })

  it.each([true, false])('somebody with a restricted role (active: %s)', async (active) => {
    for (const role of ['boss', 'lead', 'editor']) {
      const person = await memberOf(app, owner, at, { roles: [role], active })
      expect(await answers(person), role).toEqual(['forbidden', 'forbidden'])
    }
  })

  it('an active owner of the account, whatever their role here', async () => {
    const second = await addSecondOwner(app, owner, at.accountId)
    await addProjectMember(owner, at.projectId, second.id, ['client_qc'])
    expect(await answers(second)).toEqual(['forbidden', 'forbidden'])
    await setProjectMemberActive(owner, at.projectId, second.id, false)
    expect(await answers(second)).toEqual(['forbidden', 'forbidden'])
  })

  it.each([true, false])(
    'somebody an owner offers a restricted role: that invitation stays (active: %s)',
    async (active) => {
      const person = await memberOf(app, owner, at, { roles: ['client_qc'], active })
      const id = await inviteUser(owner, at, person, { roles: ['lead'], partyId: at.client })
      expect(await answers(person)).toEqual(['role_not_allowed', 'role_not_allowed'])
      expect(await withdrawn(owner, id)).toEqual([false])
      // The owner may, and withdraws it.
      expect(await deactivate(at.boss, at, person)).toBe('deactivated')
      expect(await withdrawn(owner, id)).toEqual([true])
    },
  )
})

describe('somebody taken out of the company account', () => {
  async function takenOut(over: { roles?: readonly string[] } = {}): Promise<[Site, User]> {
    const at = await site()
    const person = await memberOf(app, owner, at, {
      roles: over.roles ?? ['client_qc'],
      partyId: at.client,
    })
    const r = await personRemove(app, at.boss.token, at.accountId, person.id)
    expect(r.outcome).toBe('removed')
    return [at, person]
  }

  it('no manager takes them back, whatever the roles; the project is not told apart', async () => {
    for (const roles of [['client_qc'], ['lead']]) {
      const [at, person] = await takenOut({ roles })
      const before = await snapshot(owner, at.accountId)
      expect(await set(at.manager, at, person, ['client_qc'], at.client)).toBe('person_removed')
      expect(await snapshot(owner, at.accountId)).toEqual(before)
    }
  })

  it('also when a manager had taken them out of the project before', async () => {
    const at = await site()
    const person = await memberOf(app, owner, at, { roles: ['client_qc'], partyId: at.client })
    expect(await deactivate(at.manager, at, person)).toBe('deactivated')
    expect(await personRemove(app, at.boss.token, at.accountId, person.id)).toMatchObject({
      outcome: 'removed',
    })
    expect(await set(at.manager, at, person, ['client_qc'], at.client)).toBe('person_removed')
  })

  it('an owner takes them back: person_restored, and then a manager works with them again', async () => {
    const [at, person] = await takenOut()
    expect(await set(at.boss, at, person, ['client_qc'], at.client)).toBe('updated')
    expect(await storedEvents(owner, at.accountId)).toEqual([
      { user_id: person.id, action: 'person_removed', created_by: at.boss.id },
      { user_id: person.id, action: 'person_restored', created_by: at.boss.id },
    ])
    expect(await deactivate(at.manager, at, person)).toBe('deactivated')
    expect(await set(at.manager, at, person, ['client_qc'], at.client)).toBe('updated')
    // Taken back once is enough: no further event.
    expect(await storedEvents(owner, at.accountId)).toHaveLength(2)
    expect((await operationsOf(at, person)).map((o) => o.detail['action'])).toEqual([
      'person_removed',
      'member_reactivated',
      'member_deactivated',
      'member_reactivated',
    ])
  })

  it('a removal from another company account does not count here', async () => {
    const [, person] = await takenOut()
    const at = await site()
    await addProjectMember(owner, at.projectId, person.id, ['client_qc'])
    await setProjectMemberActive(owner, at.projectId, person.id, false)
    expect(await set(at.manager, at, person, ['client_qc'], at.client)).toBe('updated')
    expect(await storedEvents(owner, at.accountId)).toEqual([])
  })
})

describe('app_project_member_deactivate', () => {
  it('ends this membership only: roles and party stay in the row, one operation', async () => {
    const at = await site()
    const second = await sibling(app, at)
    const person = await memberOf(app, owner, at, { roles: ['client_qc'], partyId: at.client })
    await addProjectMember(owner, second.projectId, person.id, ['viewer'])
    const old = await memberRow(owner, at.projectId, person)
    expect(await deactivate(at.manager, at, person)).toBe('deactivated')
    expect(await memberRow(owner, at.projectId, person)).toEqual({ ...old, active: false })
    expect(await projectAccess(app, person.token, at.projectId)).toEqual([])
    expect(await projectAccess(app, person.token, second.projectId)).toHaveLength(1)
    expect((await operationsOf(at, person)).map((o) => [o.actor_id, o.detail])).toEqual([
      [
        at.manager.id,
        {
          action: 'member_deactivated',
          before: membership(['client_qc'], at.client, true),
          after: membership(['client_qc'], at.client, false),
        },
      ],
    ])
    // Nothing is said about the company account.
    expect(await storedEvents(owner, at.accountId)).toEqual([])
  })

  it('withdraws the invitations to them and by them, in this project only', async () => {
    const at = await site()
    const second = await sibling(app, at)
    const elsewhere = await newParty(app, second, 'client')
    const [person, other, third] = [
      await memberOf(app, owner, at, { roles: ['client_qc'] }),
      await memberOf(app, owner, at),
      await newUserWithSession(app),
    ]
    const offer = { roles: ['client_qc'], partyId: at.client }
    const to = await inviteUser(owner, at, person, { ...offer, expiresIn: '-1 day' })
    const by = await inviteUser(owner, at, other, { ...offer, by: person.id })
    const kept = await inviteUser(owner, at, third, offer)
    const there = await inviteUser(owner, second, person, { ...offer, partyId: elsewhere })
    expect(await deactivate(at.manager, at, person)).toBe('deactivated')
    expect(await withdrawn(owner, to, by, kept, there)).toEqual([true, true, false, false])
  })

  it('repeated: deactivated again; only invitations opened since are withdrawn', async () => {
    const at = await site()
    const person = await memberOf(app, owner, at, { roles: ['client_qc'] })
    expect(await deactivate(at.manager, at, person)).toBe('deactivated')
    const before = await snapshot(owner, at.accountId)
    expect(await deactivate(at.manager, at, person)).toBe('deactivated')
    expect(await snapshot(owner, at.accountId)).toEqual(before)
    const id = await inviteUser(owner, at, person, { roles: ['client_qc'], partyId: at.client })
    expect(await deactivate(at.manager, at, person)).toBe('deactivated')
    expect(await withdrawn(owner, id)).toEqual([true])
    expect(await operationsOf(at, person)).toHaveLength(1)
  })

  it('an invitation with a hidden address does not stop it', async () => {
    const at = await site()
    const person = await memberOf(app, owner, at, { roles: ['client_qc'] })
    const other = await newUserWithSession(app)
    const id = await inviteUser(owner, at, other, {
      partyId: at.client,
      by: person.id,
      expiresIn: '-1 day',
    })
    await closeInvitation(owner, id, 'hidden')
    expect(await deactivate(at.boss, at, person)).toBe('deactivated')
    expect(await withdrawn(owner, id)).toEqual([false])
  })

  it('in an archived project and before an installation too', async () => {
    const at = await site()
    const person = await memberOf(app, owner, at, { roles: ['client_qc'] })
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await deactivate(at.manager, at, person)).toBe('deactivated')
    const empty = await newFirm(app)
    const early = await memberOf(app, owner, empty)
    expect(await deactivate(empty.boss, empty, early)).toBe('deactivated')
    for (const [firm, user] of [
      [at, person],
      [empty, early],
    ] as const) {
      expect((await memberRow(owner, firm.projectId, user)).active).toBe(false)
    }
  })

  it('an owner takes themselves and another owner out: the ownership and its view stay', async () => {
    const at = await site()
    const second = await addSecondOwner(app, owner, at.accountId)
    await addProjectMember(owner, at.projectId, second.id, ['viewer'])
    for (const person of [second, at.boss]) {
      expect(await deactivate(at.boss, at, person)).toBe('deactivated')
      expect(await projectAccess(app, person.token, at.projectId)).toMatchObject([
        { account_role: 'owner', is_member: false },
      ])
    }
    expect(await storedEvents(owner, at.accountId)).toEqual([])
  })
})

describe('app_project_join', () => {
  it('an owner who was never in the project: a row of their own, with or without a party', async () => {
    const at = await site()
    for (const [roles, partyId] of [
      [['viewer', 'lead'], null],
      [['sub_qc'], at.sub],
      [['viewer', 'client_qc'], at.client],
      [['main_qc'], null],
    ] as const) {
      const person = await addSecondOwner(app, owner, at.accountId)
      expect(await projectJoin(app, person.token, at.projectId, roles, partyId)).toBe('joined')
      expect(await memberRow(owner, at.projectId, person)).toMatchObject({
        role_keys: roles.toSorted(),
        party_id: partyId,
        active: true,
        created_by: person.id,
      })
      expect((await operationsOf(at, person)).map((o) => [o.actor_id, o.detail])).toEqual([
        [
          person.id,
          {
            action: 'member_joined',
            before: null,
            after: membership(roles.toSorted(), partyId, true),
          },
        ],
      ])
    }
    expect(await storedEvents(owner, at.accountId)).toEqual([])
  })

  it('an owner who had left: the same row, a new beginning, their open invitation withdrawn', async () => {
    const at = await site()
    await setProjectMemberActive(owner, at.projectId, at.boss.id, false)
    await backdate(owner, at.projectId, at.boss)
    const old = await memberRow(owner, at.projectId, at.boss)
    const id = await inviteUser(owner, at, at.boss, { roles: ['lead'], partyId: at.client })
    expect(await projectJoin(app, at.boss.token, at.projectId, ['viewer'])).toBe('joined')
    const now = await memberRow(owner, at.projectId, at.boss)
    expect(now).toMatchObject({ id: old.id, role_keys: ['viewer'], active: true })
    expect(now.activated_at.getUTCFullYear()).toBeGreaterThan(2020)
    expect(await withdrawn(owner, id)).toEqual([true])
    expect((await operationsOf(at, at.boss)).map((o) => o.detail)).toEqual([
      {
        action: 'member_joined',
        before: membership(old.role_keys, null, false),
        after: membership(['viewer'], null, true),
      },
    ])
  })

  it('already_member with roles, without roles and in an archived project; nothing changes', async () => {
    const at = await site()
    const empty = await sibling(app, at)
    await owner.query(`update project_member set role_keys = '{}' where project_id = $1`, [
      empty.projectId,
    ])
    await setProjectStatus(owner, empty.projectId, 'archived')
    const before = await snapshot(owner, at.accountId)
    for (const { projectId } of [at, empty]) {
      expect(await projectJoin(app, at.boss.token, projectId, ['viewer'])).toBe('already_member')
    }
    expect(await snapshot(owner, at.accountId)).toEqual(before)
  })

  it('forbidden for a manager and a member, not_found for everybody else', async () => {
    const at = await site()
    const member = await memberOf(app, owner, at, { roles: ['viewer'] })
    const former = await addSecondOwner(app, owner, at.accountId)
    await endAccountMember(owner, at.accountId, former.id)
    const clerk = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, clerk.id, 'project_manager')
    const other = await site()
    const before = await snapshot(owner, at.accountId)
    for (const [label, person, outcome] of [
      ['a manager', at.manager, 'forbidden'],
      ['a member', member, 'forbidden'],
      ['a former owner', former, 'not_found'],
      ['somebody of the account without ownership', clerk, 'not_found'],
      ["another account's owner", other.boss, 'not_found'],
    ] as const) {
      expect(await projectJoin(app, person.token, at.projectId, ['viewer'], at.client), label).toBe(
        outcome,
      )
    }
    expect(await snapshot(owner, at.accountId)).toEqual(before)
  })

  it('the state of the project and the rules of roles, with nothing written', async () => {
    const at = await site()
    const person = await addSecondOwner(app, owner, at.accountId)
    const before = await snapshot(owner, at.accountId)
    for (const [label, roles, partyId, outcome] of [
      ['no roles', [], null, 'role_unknown'],
      ['a role that needs a party', ['sub_qc'], null, 'party_required'],
      ['a role of another side', ['client_qc'], null, 'party_required'],
      ['one with a role for any', ['viewer', 'client_qc'], null, 'party_required'],
      ['roles for two sides', ['main_qc', 'client_qc'], null, 'party_required'],
      ['roles for two sides, with a party', ['main_qc', 'client_qc'], at.client, 'party_mismatch'],
      ['a role for another kind', ['sub_qc'], at.client, 'party_mismatch'],
      ['no such party', ['viewer'], randomUUID(), 'party_unknown'],
    ] as const) {
      const answer = await projectJoin(app, person.token, at.projectId, roles, partyId)
      expect(answer, label).toBe(outcome)
    }
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await projectJoin(app, person.token, at.projectId, ['viewer'])).toBe('project_archived')
    expect(await snapshot(owner, at.accountId)).toEqual(before)
    const empty = await newFirm(app)
    const second = await addSecondOwner(app, owner, empty.accountId)
    expect(await projectJoin(app, second.token, empty.projectId, ['viewer'])).toBe('setup_pending')
  })
})

describe('in an account that is not active', () => {
  it('nobody has a level: not_found from the three functions, also for its owner', async () => {
    const at = await site()
    const person = await memberOf(app, owner, at, { roles: ['client_qc'] })
    const second = await addSecondOwner(app, owner, at.accountId)
    for (const status of ['suspended', 'closed'] as const) {
      await setAccountStatus(owner, at.accountId, status)
      const before = await snapshot(owner, at.accountId)
      for (const caller of [at.boss, at.manager]) {
        expect(await set(caller, at, person, ['client_qc'], at.client)).toBe('not_found')
        expect(await deactivate(caller, at, person)).toBe('not_found')
      }
      expect(await projectJoin(app, second.token, at.projectId, ['viewer'])).toBe('not_found')
      expect(await snapshot(owner, at.accountId)).toEqual(before)
    }
  })
})

it('a restored person whose event an owner wrote elsewhere stays removed here', async () => {
  // The event is asked per account: a restoration in one says nothing in the other.
  const [at, other] = [await site(), await site()]
  const person = await memberOf(app, owner, at, { roles: ['client_qc'], active: false })
  await writeEvent(owner, at, person, 'person_removed')
  await writeEvent(owner, other, person, 'person_restored')
  expect(await set(at.manager, at, person, ['client_qc'], at.client)).toBe('person_removed')
})
