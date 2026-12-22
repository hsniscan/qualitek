// Taking a role away at the same moment as somebody gets it (decision 0014, "Testler", Yarış):
// accepting an invitation, giving a member the role, an owner joining, opening an invitation,
// taking a person out of the company account, and another change of roles. In both orders, on two
// real connections: the second one stands at a lock of the first before the first commits. Whoever
// comes second sees what the first did; the role is left with nobody.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { User } from './helpers/accounts.ts'
import { beginScope } from './helpers/install.ts'
import { invitationAccept, invitationCreate, registered, sent } from './helpers/invitations.ts'
import { addSecondOwner, backendPid, untilWaiting } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, installedFirm, memberOf, newParty, plainRole } from './helpers/people.ts'
import {
  memberId,
  memberRow,
  memberSet,
  personRemove,
  projectJoin,
} from './helpers/people-members.ts'
import {
  activate,
  currentDefinition,
  currentRoles,
  definitionLock,
  without,
  writeChange,
} from './helpers/role-change.ts'
import type { Roles } from './helpers/role-change.ts'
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

type Call = (client: pg.ClientBase) => Promise<unknown>

/** `first` runs and stays open; `second` waits for a lock it holds; then `first` commits. */
async function race(at: Firm, first: Call, second: Call): Promise<readonly unknown[]> {
  const [one, two] = await Promise.all([db.app(), db.app()])
  try {
    await beginScope(one, at)
    const before = await first(one)
    await beginScope(two, at)
    const pid = await backendPid(two)
    const waiting = second(two)
    await untilWaiting(owner, pid)
    await one.query('commit')
    const after = await waiting
    await two.query('commit')
    return [before, after]
  } finally {
    await Promise.all([one.end(), two.end()])
  }
}

const START: Roles = { ...ROLES, crew: plainRole() }

/** Changes the roles as the handler does; the answer in one word, with the numbers when it is done. */
const changing =
  (at: Firm, by: User, change: (roles: Roles) => Roles, moveTo: string | null = null): Call =>
  async (client) => {
    const lock = await definitionLock(client, by.token, at.projectId)
    if (lock.outcome !== 'locked') return lock.outcome
    // Read under the lock, as the handler does when it builds the patch anew.
    const roles = change(await currentRoles(client, at.projectId))
    const { patchId } = await writeChange(client, by, at, roles)
    const done = await activate(client, by.token, at.projectId, patchId, moveTo)
    return done.outcome === 'activated'
      ? [done.moved, done.cleared, done.revoked].join(' ')
      : done.outcome
  }
/** `viewer` goes, its members move to `crew`; the answer is "moved cleared revoked". */
const removing = (at: Firm, by = at.boss): Call =>
  changing(at, by, (roles) => without(roles, 'viewer'), 'crew')

interface Scene {
  readonly at: Firm
  readonly party: string
}
async function scene(): Promise<Scene> {
  const at = await installedFirm(app, START)
  return { at, party: await newParty(app, at, 'client') }
}

const stored = async (at: Firm, user: User): Promise<readonly unknown[]> => {
  const { active, role_keys } = await memberRow(owner, at.projectId, user)
  return [active, ...role_keys]
}

/** After every race: the role is in no membership and no unclosed invitation. */
async function expectGone(at: Firm): Promise<void> {
  const r = await owner.query<{ n: number }>(
    `select (select count(*) from project_member
              where project_id = $1 and 'viewer' = any(role_keys))::int
          + (select count(*) from invitation
              where project_id = $1 and 'viewer' = any(role_keys)
                and accepted_at is null and revoked_at is null)::int as n`,
    [at.projectId],
  )
  expect(r.rows[0]?.n).toBe(0)
}

describe('an invitation with the role is accepted', () => {
  async function invited(): Promise<Scene & { guest: User; accepting: Call }> {
    const s = await scene()
    const link = await sent(owner, s.at, { partyId: s.party })
    const guest = await registered(app, link.email)
    const accepting: Call = async (c) => (await invitationAccept(c, guest.token, link.h1)).outcome
    return { ...s, guest, accepting }
  }

  it('first: the new member moves like everybody else', async () => {
    const { at, guest, accepting } = await invited()
    expect(await race(at, accepting, removing(at))).toEqual(['accepted', '1 0 0'])
    expect(await stored(at, guest)).toEqual([true, 'crew'])
    await expectGone(at)
  })

  it('second: the invitation is withdrawn by then', async () => {
    const { at, accepting } = await invited()
    expect(await race(at, removing(at), accepting)).toEqual(['0 0 1', 'revoked'])
    await expectGone(at)
  })
})

describe('a member is given the role', () => {
  async function member(active = true): Promise<Scene & { person: User; giving: Call }> {
    const s = await scene()
    const place = { roles: ['client_qc'], partyId: s.party, active }
    const person = await memberOf(app, owner, s.at, place)
    const id = await memberId(owner, s.at.projectId, person)
    const { token } = s.at.boss
    const giving: Call = (c) => memberSet(c, token, s.at.projectId, id, ['viewer'], s.party, active)
    return { ...s, person, giving }
  }

  it.each([true, false])('first (active before: %s): they move', async (active) => {
    const { at, person, giving } = await member(active)
    expect(await race(at, giving, removing(at))).toEqual(['updated', '1 0 0'])
    expect(await stored(at, person)).toEqual([true, 'crew'])
    await expectGone(at)
  })

  it.each([true, false])('second (active before: %s): there is no such role', async (active) => {
    const { at, person, giving } = await member(active)
    expect(await race(at, removing(at), giving)).toEqual(['0 0 0', 'role_unknown'])
    expect(await stored(at, person)).toEqual([active, 'client_qc'])
    await expectGone(at)
  })

  it('an owner gives it to themselves', async () => {
    for (const first of [true, false]) {
      const { at } = await scene()
      const second = await addSecondOwner(app, owner, at.accountId)
      const joining: Call = (c) => projectJoin(c, second.token, at.projectId, ['viewer'])
      const answers = first
        ? await race(at, joining, removing(at))
        : await race(at, removing(at), joining)
      expect(answers).toEqual(first ? ['joined', '1 0 0'] : ['0 0 0', 'role_unknown'])
      await expectGone(at)
    }
  })
})

describe('an invitation with the role is opened', () => {
  it('first: it is withdrawn; second: there is no such role', async () => {
    for (const first of [true, false]) {
      const { at, party } = await scene()
      const opening: Call = async (c) =>
        (await invitationCreate(c, at.boss.token, at.projectId, { partyId: party })).outcome
      const answers = first
        ? await race(at, opening, removing(at))
        : await race(at, removing(at), opening)
      expect(answers).toEqual(first ? ['created', '0 0 1'] : ['0 0 0', 'role_unknown'])
      await expectGone(at)
    }
  })
})

describe('a member with the role is taken out of the company account', () => {
  it('first: the role is only cleared; second: they are out with the new role', async () => {
    for (const first of [true, false]) {
      const { at, party } = await scene()
      const person = await memberOf(app, owner, at, { roles: ['viewer'], partyId: party })
      const leaving: Call = async (c) =>
        (await personRemove(c, at.boss.token, at.accountId, person.id)).outcome
      const answers = first
        ? await race(at, leaving, removing(at))
        : await race(at, removing(at), leaving)
      expect(answers).toEqual(first ? ['removed', '0 1 0'] : ['1 0 0', 'removed'])
      expect(await stored(at, person)).toEqual(first ? [false] : [false, 'crew'])
      await expectGone(at)
    }
  })
})

describe('two changes of roles', () => {
  const adding = (at: Firm, by: User): Call =>
    changing(at, by, (roles) => ({ ...roles, fresh: plainRole() }))

  it('the second one starts from what the first one wrote', async () => {
    const { at } = await scene()
    const other = await addSecondOwner(app, owner, at.accountId)
    expect(await race(at, adding(at, at.boss), removing(at, other))).toEqual(['0 0 0', '0 0 0'])
    expect(Object.keys(await currentRoles(owner, at.projectId)).toSorted()).toEqual(
      [...Object.keys(without(START, 'viewer')), 'fresh'].toSorted(),
    )
    // Both rows name the version before them: nothing was written past the other.
    const r = await owner.query<{ base: string; result: string }>(
      `select base_version_id as base, result_version_id as result from definition_patch
        where project_id = $1 and base_version_id is not null`,
      [at.projectId],
    )
    const last = r.rows.find((row) => r.rows.some((p) => p.result === row.base))
    expect(r.rows).toHaveLength(2)
    expect(last?.result).toBe(await currentDefinition(owner, at.projectId))
  })

  it('a manager whose role the owner takes away meanwhile changes nothing', async () => {
    const deputy = plainRole({ definition: 'edit', manage_users: true })
    const at = await installedFirm(app, { ...START, deputy })
    const partyId = await newParty(app, at, 'client')
    const manager = await memberOf(app, owner, at, { roles: ['deputy'], partyId })
    const first = changing(at, at.boss, (roles) => without(roles, 'deputy'), 'crew')
    // The owner has the role too: an installation gives them every administrator role.
    expect(await race(at, first, adding(at, manager))).toEqual(['2 0 0', 'forbidden'])
    expect(await stored(at, manager)).toEqual([true, 'crew'])
  })
})
