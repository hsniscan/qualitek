// Taking somebody out of the company account (decision 0013 §1, §8, §11): whom, what ends, what
// stays, which events and operations it leaves, and that no owner is made of such a person. The
// functions run as the application role; the owner only prepares and reads. The races are in
// people-member-races.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addAccountMember,
  addProjectMember,
  extraSession,
  myAccounts,
  myProjectIds,
  newUserWithSession,
  setAccountStatus,
  setProjectMemberActive,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { key32 } from './helpers/auth.ts'
import {
  accountEvents,
  accountMembers,
  activeOwners,
  addSecondOwner,
  endAccountMember,
  newFirm,
  ownerAdd,
  storedEvents,
} from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import {
  installedFirm,
  invite,
  memberOf,
  membershipOperations,
  newParty,
} from './helpers/people.ts'
import {
  closeInvitation,
  inviteUser,
  memberId,
  memberRow,
  memberSet,
  personRemove,
  refused,
  removed,
  sibling,
  snapshot,
  withdrawn,
  writeEvent,
} from './helpers/people-members.ts'
import type { RemoveResult } from './helpers/people-members.ts'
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

const remove = (caller: User, at: Firm, person: Pick<User, 'id'>): Promise<RemoveResult> =>
  personRemove(app, caller.token, at.accountId, person.id)
const makeOwner = async (at: Firm, person: User): Promise<string> =>
  (await ownerAdd(app, at.boss.token, at.accountId, person.id)).outcome

const eventId = async (at: Firm, action: string): Promise<string | undefined> =>
  (await accountEvents(app, at.boss.token, at.accountId)).find((e) => e.action === action)?.event_id

const isActive = async (at: Firm, person: User): Promise<boolean> =>
  (await memberRow(owner, at.projectId, person)).active

describe('app_account_person_remove', () => {
  it('somebody who owns nothing: every project of the account, archived ones too, no other', async () => {
    const at = await installedFirm(app)
    const [second, archived, left] = [
      await sibling(app, at),
      await sibling(app, at),
      await sibling(app, at),
    ]
    const elsewhere = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const person = await memberOf(app, owner, at, { roles: ['client_qc'], partyId })
    const colleague = await memberOf(app, owner, at, { roles: ['viewer'] })
    for (const place of [second, archived, left, elsewhere]) {
      await addProjectMember(owner, place.projectId, person.id, ['viewer'])
    }
    await setProjectMemberActive(owner, left.projectId, person.id, false)
    await setProjectStatus(owner, archived.projectId, 'archived')
    const there = await snapshot(owner, elsewhere.accountId)
    const old = await memberRow(owner, at.projectId, person)

    expect(await remove(at.boss, at, person)).toEqual(removed(3, 0))
    // The rows stay, with roles and party.
    expect(await memberRow(owner, at.projectId, person)).toEqual({ ...old, active: false })
    for (const place of [second, archived, left]) expect(await isActive(place, person)).toBe(false)
    expect(await isActive(at, colleague)).toBe(true)
    expect(await snapshot(owner, elsewhere.accountId)).toEqual(there)
    // Their session goes on and finds only what is left.
    expect(await myProjectIds(app, person.token)).toEqual([elsewhere.projectId])
    expect((await myAccounts(app, person.token)).map((a) => a.account_id)).toEqual([
      elsewhere.accountId,
    ])
    // No membership of the account is made up for them.
    expect((await accountMembers(owner, at.accountId)).map((m) => m.user_id)).toEqual([at.boss.id])
    expect(await storedEvents(owner, at.accountId)).toEqual([
      { user_id: person.id, action: 'person_removed', created_by: at.boss.id },
    ])
  })

  it('one operation per membership ended, all tied to the event', async () => {
    const at = await installedFirm(app)
    const second = await sibling(app, at)
    const partyId = await newParty(app, at, 'client')
    const person = await memberOf(app, owner, at, { roles: ['client_qc'], partyId })
    await addProjectMember(owner, second.projectId, person.id, ['viewer'])
    expect(await remove(at.boss, at, person)).toEqual(removed(2, 0))
    const event_id = await eventId(at, 'person_removed')
    expect(event_id).toBeDefined()
    const operation = async (
      place: Firm,
      role_keys: readonly string[],
      party_id: string | null,
    ): Promise<object> => ({
      project_id: place.projectId,
      account_id: at.accountId,
      actor_id: at.boss.id,
      created_by: at.boss.id,
      source_ref: `project_member:${await memberId(owner, place.projectId, person)}`,
      record_count: 0,
      detail: {
        action: 'person_removed',
        before: { role_keys, party_id, active: true },
        after: { role_keys, party_id, active: false },
        event_id,
      },
    })
    const ofMembers = (await membershipOperations(owner, at.projectId, second.projectId)).filter(
      (o) => o.source_ref.startsWith('project_member:'),
    )
    expect(ofMembers).toHaveLength(2)
    expect(ofMembers).toEqual(
      expect.arrayContaining([
        await operation(at, ['client_qc'], partyId),
        await operation(second, ['viewer'], null),
      ]),
    )
  })

  it('the invitations to them and by them, also in a project they are not in', async () => {
    const at = await installedFirm(app)
    const [second, archived] = [await sibling(app, at), await sibling(app, at)]
    const elsewhere = await installedFirm(app)
    const parties = new Map<Firm, string>()
    for (const place of [at, second, archived, elsewhere]) {
      parties.set(place, await newParty(app, place, 'client'))
    }
    const to = (place: Firm): { roles: string[]; partyId: string } => ({
      roles: ['client_qc'],
      partyId: parties.get(place) ?? '',
    })
    const person = await memberOf(app, owner, at)
    const by = person.id
    const both = await inviteUser(owner, at, person, { ...to(at), by })
    const expired = await inviteUser(owner, second, person, {
      ...to(second),
      expiresIn: '-1 day',
      roles: ['lead'],
    })
    const sent = await invite(owner, archived, { email: 'x@example.test', ...to(archived), by })
    const kept = await invite(owner, at, { email: 'y@example.test', ...to(at) })
    const there = [
      await inviteUser(owner, elsewhere, person, to(elsewhere)),
      await invite(owner, elsewhere, { email: 'x@example.test', ...to(elsewhere), by }),
    ]
    await setProjectStatus(owner, archived.projectId, 'archived')
    expect(await remove(at.boss, at, person)).toEqual(removed(1, 3))
    expect(await withdrawn(owner, both, expired, sent, kept, ...there)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
    ])
    const event_id = await eventId(at, 'person_removed')
    const logged = (
      await membershipOperations(owner, at.projectId, second.projectId, archived.projectId)
    ).filter((o) => o.detail['action'] === 'invitation_revoked')
    expect(
      logged.map((o) => [o.project_id, o.source_ref, o.detail['event_id']]).toSorted(),
    ).toEqual(
      [
        [at.projectId, `invitation:${both}`, event_id],
        [second.projectId, `invitation:${expired}`, event_id],
        [archived.projectId, `invitation:${sent}`, event_id],
      ].toSorted(),
    )
  })

  it('an invitation with a hidden address, to them or by them, does not stop it', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const person = await memberOf(app, owner, at)
    const expired = { partyId, expiresIn: '-1 day' }
    const ids = [
      await inviteUser(owner, at, person, expired),
      await invite(owner, at, { email: 'x@example.test', by: person.id, ...expired }),
    ]
    for (const id of ids) await closeInvitation(owner, id, 'hidden')
    expect(await remove(at.boss, at, person)).toEqual(removed(1, 0))
    expect(await withdrawn(owner, ...ids)).toEqual([false, false])
  })

  it('an active owner: the ownership ends in the same call, and both events say so', async () => {
    const at = await installedFirm(app)
    const second = await addSecondOwner(app, owner, at.accountId)
    await addProjectMember(owner, at.projectId, at.boss.id, ['viewer'])
    // The other one, who opened the account, too.
    expect(await remove(second, at, at.boss)).toEqual(removed(1, 0))
    expect(await activeOwners(owner, at.accountId)).toEqual([second.id])
    expect(
      (await accountMembers(owner, at.accountId)).find((m) => m.user_id === at.boss.id),
    ).toMatchObject({ account_role: 'owner', active: false, ended: true, ended_by: second.id })
    expect(await storedEvents(owner, at.accountId)).toEqual([
      { user_id: at.boss.id, action: 'owner_removed', created_by: second.id },
      { user_id: at.boss.id, action: 'person_removed', created_by: second.id },
    ])
    expect(await myProjectIds(app, at.boss.token)).toEqual([])
    expect(await accountEvents(app, at.boss.token, at.accountId)).toEqual([])
  })

  it('an owner may take themselves out while another one stays', async () => {
    const at = await installedFirm(app)
    expect(await remove(at.boss, at, at.boss)).toEqual(refused('last_owner'))
    const second = await addSecondOwner(app, owner, at.accountId)
    expect(await remove(at.boss, at, at.boss)).toEqual(removed(1, 0))
    expect(await activeOwners(owner, at.accountId)).toEqual([second.id])
  })

  it('other rows of the account end too, without an ownership event; ended ones stay', async () => {
    const at = await installedFirm(app)
    const clerk = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, clerk.id, 'member')
    const former = await addSecondOwner(app, owner, at.accountId)
    await endAccountMember(owner, at.accountId, former.id)
    const before = (await accountMembers(owner, at.accountId)).find((m) => m.user_id === former.id)
    for (const person of [clerk, former]) {
      expect(await remove(at.boss, at, person)).toEqual(removed(0, 0))
    }
    const rows = new Map((await accountMembers(owner, at.accountId)).map((m) => [m.user_id, m]))
    expect(rows.get(clerk.id)).toMatchObject({
      account_role: 'member',
      active: false,
      ended_by: at.boss.id,
    })
    expect(rows.get(former.id)).toEqual(before)
    expect((await storedEvents(owner, at.accountId)).map((e) => [e.user_id, e.action])).toEqual([
      [clerk.id, 'person_removed'],
      [former.id, 'person_removed'],
    ])
  })

  it('last_owner for the only active one: nothing ends, in no project', async () => {
    const at = await installedFirm(app)
    const former = await addSecondOwner(app, owner, at.accountId)
    await endAccountMember(owner, at.accountId, former.id)
    const elsewhere = await installedFirm(app)
    await addSecondOwner(app, owner, elsewhere.accountId)
    const before = await snapshot(owner, at.accountId)
    expect(await remove(at.boss, at, at.boss)).toEqual(refused('last_owner'))
    expect(await snapshot(owner, at.accountId)).toEqual(before)
  })

  it('somebody who already left every project: the event alone', async () => {
    const at = await installedFirm(app)
    const person = await memberOf(app, owner, at, { roles: ['viewer'], active: false })
    const before = await membershipOperations(owner, at.projectId)
    expect(await remove(at.boss, at, person)).toEqual(removed(0, 0))
    expect(await storedEvents(owner, at.accountId)).toEqual([
      { user_id: person.id, action: 'person_removed', created_by: at.boss.id },
    ])
    expect(await membershipOperations(owner, at.projectId)).toEqual(before)
  })

  it('repeated: removed with zeros and nothing written; what came since ends with a new event', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const person = await memberOf(app, owner, at, { roles: ['viewer'] })
    expect(await remove(at.boss, at, person)).toEqual(removed(1, 0))
    const before = await snapshot(owner, at.accountId)
    expect(await remove(at.boss, at, person)).toEqual(removed(0, 0))
    expect(await snapshot(owner, at.accountId)).toEqual(before)
    const id = await inviteUser(owner, at, person, { partyId })
    expect(await remove(at.boss, at, person)).toEqual(removed(0, 1))
    expect(await withdrawn(owner, id)).toEqual([true])
    const events = await accountEvents(app, at.boss.token, at.accountId)
    expect(events.map((e) => e.action)).toEqual(['person_removed', 'person_removed'])
    const revoked = (await membershipOperations(owner, at.projectId)).find(
      (o) => o.source_ref === `invitation:${id}`,
    )
    expect(revoked?.detail['event_id']).toBe(events[0]?.event_id)
  })

  it('works while the account is suspended; in a closed one nothing is written (0039)', async () => {
    const at = await installedFirm(app)
    const [person, other] = [
      await memberOf(app, owner, at, { roles: ['viewer'] }),
      await memberOf(app, owner, at, { roles: ['viewer'] }),
    ]
    await setAccountStatus(owner, at.accountId, 'suspended')
    expect(await remove(at.boss, at, person)).toEqual(removed(1, 0))
    expect(await remove(at.boss, at, at.boss)).toEqual(refused('last_owner'))
    await setAccountStatus(owner, at.accountId, 'closed')
    const before = await snapshot(owner, at.accountId)
    for (const someone of [other, at.boss, person]) {
      expect(await remove(at.boss, at, someone)).toEqual(refused('account_inactive'))
    }
    expect(await snapshot(owner, at.accountId)).toEqual(before)
  })

  it('person_not_found alike for everybody without a row here', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const elsewhere = await installedFirm(app)
    const invited = await newUserWithSession(app)
    await inviteUser(owner, at, invited, { partyId })
    const before = await snapshot(owner, at.accountId, elsewhere.accountId)
    for (const [label, id] of [
      ['no such user', randomUUID()],
      ['a registered stranger', (await newUserWithSession(app)).id],
      ['somebody only invited', invited.id],
      ["another account's owner", elsewhere.boss.id],
      ["another account's member", (await memberOf(app, owner, elsewhere)).id],
      ['a membership id', await memberId(owner, at.projectId, at.boss)],
    ] as const) {
      expect(await remove(at.boss, at, { id }), label).toEqual(refused('person_not_found'))
    }
    const [accountRows, events] = await snapshot(owner, at.accountId, elsewhere.accountId)
    expect([accountRows, events]).toEqual(before.slice(0, 2))
  })

  it('refused to everybody but an active owner of this account, with nothing changed', async () => {
    const at = await installedFirm(app)
    const target = await memberOf(app, owner, at, { roles: ['viewer'] })
    const manager = await memberOf(app, owner, at, { roles: ['boss'] })
    const former = await addSecondOwner(app, owner, at.accountId)
    await addProjectMember(owner, at.projectId, former.id, ['boss'])
    await endAccountMember(owner, at.accountId, former.id)
    const clerk = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, clerk.id, 'project_manager')
    const other = await newFirm(app)
    const revoked = await extraSession(owner, at.boss.id, { revoked: true })
    const before = await snapshot(owner, at.accountId)
    for (const [label, token, outcome] of [
      ['no session', key32(), 'not_authenticated'],
      ['a closed session', revoked, 'not_authenticated'],
      ['a manager', manager.token, 'not_found'],
      ['the person themselves', target.token, 'not_found'],
      ['a former owner', former.token, 'not_found'],
      ["another account's owner", other.boss.token, 'not_found'],
      ['somebody of the account without ownership', clerk.token, 'forbidden'],
    ] as const) {
      const answer = await personRemove(app, token, at.accountId, target.id)
      expect(answer, label).toEqual(refused(outcome))
    }
    const nowhere = await personRemove(app, at.boss.token, randomUUID(), target.id)
    expect(nowhere).toEqual(refused('not_found'))
    expect(await snapshot(owner, at.accountId)).toEqual(before)
  })
})

describe('no owner is made of somebody who was taken out', () => {
  it('person_not_found, with nothing written, until an owner takes them back in a project', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const person = await memberOf(app, owner, at, { roles: ['viewer'] })
    expect(await makeOwner(at, person)).toBe('added')
    expect(await remove(at.boss, at, person)).toEqual(removed(1, 0))
    const id = await memberId(owner, at.projectId, person)
    expect(await makeOwner(at, person)).toBe('person_not_found')
    // Active again by some other way, which writes no event: still not.
    await setProjectMemberActive(owner, at.projectId, person.id, true)
    const before = await snapshot(owner, at.accountId)
    expect(await makeOwner(at, person)).toBe('person_not_found')
    expect(await snapshot(owner, at.accountId)).toEqual(before)
    await setProjectMemberActive(owner, at.projectId, person.id, false)

    const { token } = at.boss
    expect(await memberSet(app, token, at.projectId, id, ['viewer'], partyId, false)).toBe(
      'updated',
    )
    expect(await makeOwner(at, person)).toBe('added')
    expect((await storedEvents(owner, at.accountId)).map((e) => e.action)).toEqual([
      'owner_added',
      'owner_removed',
      'person_removed',
      'person_restored',
      'owner_added',
    ])
    expect(await activeOwners(owner, at.accountId)).toEqual([at.boss.id, person.id].toSorted())
  })

  it('an ended row with another role becomes a whole ownership once they are back', async () => {
    const at = await installedFirm(app)
    const person = await memberOf(app, owner, at, { roles: ['viewer'] })
    await addAccountMember(owner, at.accountId, person.id, 'member')
    expect(await remove(at.boss, at, person)).toEqual(removed(1, 0))
    await setProjectMemberActive(owner, at.projectId, person.id, true)
    await writeEvent(owner, at, person, 'person_restored')
    expect(await makeOwner(at, person)).toBe('added')
    expect(await activeOwners(owner, at.accountId)).toContain(person.id)
  })

  it('a removal from another account does not count', async () => {
    const [at, elsewhere] = [await installedFirm(app), await installedFirm(app)]
    const person = await memberOf(app, owner, at, { roles: ['viewer'] })
    await addProjectMember(owner, elsewhere.projectId, person.id)
    expect(await remove(elsewhere.boss, elsewhere, person)).toEqual(removed(1, 0))
    expect(await makeOwner(at, person)).toBe('added')
  })
})
