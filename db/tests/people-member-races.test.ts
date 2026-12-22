// The four writing functions of 0015 at the same moment as each other and as the undoing of an
// installation (decision 0013 §10), on real connections: who is refused without a lock, which rows
// are locked and in which order, and what the call that waited finds. The functions run as the
// application role; the owner only prepares, probes and reads.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addAccountMember,
  addProjectMember,
  newUserWithSession,
  setProjectMemberActive,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { codeOf } from './helpers/auth.ts'
import { beginScope, install, installLock, uninstallRoles, writeRevert } from './helpers/install.ts'
import {
  activeOwners,
  addSecondOwner,
  backendPid,
  newFirm,
  ownerRemove,
  storedEvents,
  untilWaiting,
} from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, installedFirm, memberOf, membershipOperations, newParty } from './helpers/people.ts'
import {
  LOCK_NOT_AVAILABLE,
  memberDeactivate,
  memberId,
  memberRow,
  memberSet,
  personRemove,
  projectJoin,
  sibling,
} from './helpers/people-members.ts'
import { createScratchDatabase, teardown, withClient } from '../src/testing/scratch.ts'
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
async function race(first: Call, second: Call): Promise<readonly unknown[]> {
  const [one, two] = await Promise.all([db.app(), db.app()])
  try {
    await one.query('begin')
    const before = await first(one)
    // Begun and with a snapshot of its own before the other commits.
    await two.query('begin')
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

/** A firm with the usual roles, a party, two managers and somebody they may change. */
interface Scene {
  readonly at: Firm
  readonly client: string
  readonly managers: readonly [User, User]
  readonly person: User
  readonly member: string
}

async function scene(over: { active?: boolean } = {}): Promise<Scene> {
  const at = await installedFirm(app)
  const client = await newParty(app, at, 'client')
  const person = await memberOf(app, owner, at, {
    roles: ['viewer'],
    partyId: client,
    active: over.active ?? true,
  })
  return {
    at,
    client,
    managers: [
      await memberOf(app, owner, at, { roles: ['lead'] }),
      await memberOf(app, owner, at, { roles: ['lead'] }),
    ],
    person,
    member: await memberId(owner, at.projectId, person),
  }
}

/** The person's roles are changed by somebody who saw them as active or not. */
const setting =
  (s: Scene, by: User, seen: boolean, roles: readonly string[] = ['client_qc']): Call =>
  (client) =>
    memberSet(client, by.token, s.at.projectId, s.member, roles, s.client, seen)
const ending =
  (s: Scene, by: User): Call =>
  (client) =>
    memberDeactivate(client, by.token, s.at.projectId, s.member)
const removing =
  (at: Firm, by: User, whom: User): Call =>
  (client) =>
    personRemove(client, by.token, at.accountId, whom.id).then((r) => r.outcome)

const actions = async (s: Scene): Promise<readonly unknown[]> =>
  (await membershipOperations(owner, s.at.projectId))
    .filter((o) => o.source_ref === `project_member:${s.member}`)
    .map((o) => o.detail['action'])
const stored = async (s: Scene): Promise<readonly unknown[]> => {
  const { active, role_keys } = await memberRow(owner, s.at.projectId, s.person)
  return [active, ...role_keys]
}

describe('two managers and one member', () => {
  it('taken out while the other changes the roles: state_changed, the person stays out', async () => {
    const s = await scene()
    const [one, two] = s.managers
    expect(await race(ending(s, one), setting(s, two, true))).toEqual([
      'deactivated',
      'state_changed',
    ])
    expect(await stored(s)).toEqual([false, 'viewer'])
    expect(await actions(s)).toEqual(['member_deactivated'])
  })

  it('the roles changed while the other takes them out: both happen, the person is out', async () => {
    const s = await scene()
    const [one, two] = s.managers
    expect(await race(setting(s, one, true), ending(s, two))).toEqual(['updated', 'deactivated'])
    expect(await stored(s)).toEqual([false, 'client_qc'])
    expect(await actions(s)).toEqual(['member_changed', 'member_deactivated'])
  })

  it('both change the roles: the last one stays, both are in the history', async () => {
    const s = await scene()
    const [one, two] = s.managers
    const second = setting(s, two, true, ['client_qc', 'viewer'])
    expect(await race(setting(s, one, true), second)).toEqual(['updated', 'updated'])
    expect(await stored(s)).toEqual([true, 'client_qc', 'viewer'])
    const operations = await membershipOperations(owner, s.at.projectId)
    const before = operations.map((o) => o.detail['before'] as { role_keys?: string[] } | null)
    expect(before.map((b) => b?.role_keys)).toEqual(
      expect.arrayContaining([['viewer'], ['client_qc']]),
    )
  })

  it('both take the same person back: the second one is told that it happened', async () => {
    const s = await scene({ active: false })
    const [one, two] = s.managers
    expect(await race(setting(s, one, false), setting(s, two, false, ['viewer']))).toEqual([
      'updated',
      'state_changed',
    ])
    expect(await stored(s)).toEqual([true, 'client_qc'])
  })

  it('both take the same person out: one operation', async () => {
    const s = await scene()
    const [one, two] = s.managers
    expect(await race(ending(s, one), ending(s, two))).toEqual(['deactivated', 'deactivated'])
    expect(await actions(s)).toEqual(['member_deactivated'])
  })
})

describe('taking somebody back and taking them out of the company account', () => {
  it('a manager who waited for the removal gets person_removed', async () => {
    const s = await scene({ active: false })
    const { at, person, managers } = s
    expect(await race(removing(at, at.boss, person), setting(s, managers[0], false))).toEqual([
      'removed',
      'person_removed',
    ])
    expect(await stored(s)).toEqual([false, 'viewer'])
  })

  it('a removal that waited for a manager ends the membership just taken back', async () => {
    const s = await scene({ active: false })
    const { at, person, managers } = s
    expect(await race(setting(s, managers[0], false), removing(at, at.boss, person))).toEqual([
      'updated',
      'removed',
    ])
    expect(await stored(s)).toEqual([false, 'client_qc'])
    expect(await actions(s)).toEqual(['member_reactivated', 'person_removed'])
    expect(await storedEvents(owner, at.accountId)).toHaveLength(1)
  })

  it('another owner who saw them active does not take them back by a change of roles', async () => {
    const s = await scene()
    const second = await addSecondOwner(app, owner, s.at.accountId)
    expect(await race(removing(s.at, s.at.boss, s.person), setting(s, second, true))).toEqual([
      'removed',
      'state_changed',
    ])
    expect((await storedEvents(owner, s.at.accountId)).map((e) => e.action)).toEqual([
      'person_removed',
    ])
  })

  it('another owner who takes them back after waiting: restored last, though begun first', async () => {
    const s = await scene({ active: false })
    const { at, person } = s
    const second = await addSecondOwner(app, owner, at.accountId)
    const [one, two] = await Promise.all([db.app(), db.app()])
    try {
      await two.query('begin')
      await two.query('select now()')
      await one.query('begin')
      expect(await removing(at, at.boss, person)(one)).toBe('removed')
      const pid = await backendPid(two)
      const waiting = setting(s, second, false)(two)
      await untilWaiting(owner, pid)
      await one.query('commit')
      expect(await waiting).toBe('updated')
      await two.query('commit')
    } finally {
      await Promise.all([one.end(), two.end()])
    }
    expect((await storedEvents(owner, at.accountId)).map((e) => e.action)).toEqual([
      'person_removed',
      'person_restored',
    ])
    // So a manager can work with them again.
    expect(await ending(s, s.managers[0])(app)).toBe('deactivated')
    expect(await setting(s, s.managers[0], false)(app)).toBe('updated')
  })
})

describe('two owners', () => {
  async function owners(): Promise<{ at: Firm; second: User }> {
    const at = await installedFirm(app)
    const second = await addSecondOwner(app, owner, at.accountId)
    await addProjectMember(owner, at.projectId, second.id, ['viewer'])
    return { at, second }
  }

  it('each takes the other out: the second is no owner any more and gets not_found', async () => {
    const { at, second } = await owners()
    expect(await race(removing(at, at.boss, second), removing(at, second, at.boss))).toEqual([
      'removed',
      'not_found',
    ])
    expect(await activeOwners(owner, at.accountId)).toEqual([at.boss.id])
    expect((await memberRow(owner, at.projectId, at.boss)).active).toBe(true)
  })

  it('each takes themselves out: the second is the last owner', async () => {
    const { at, second } = await owners()
    expect(await race(removing(at, at.boss, at.boss), removing(at, second, second))).toEqual([
      'removed',
      'last_owner',
    ])
    expect(await activeOwners(owner, at.accountId)).toEqual([second.id])
    expect((await memberRow(owner, at.projectId, second)).active).toBe(true)
  })

  it('an ownership ended while the owner takes somebody out: nobody is taken out', async () => {
    const { at, second } = await owners()
    const person = await memberOf(app, owner, at, { roles: ['viewer'] })
    const ownerGoes: Call = (client) =>
      ownerRemove(client, at.boss.token, at.accountId, second.id).then((r) => r.outcome)
    expect(await race(ownerGoes, removing(at, second, person))).toEqual(['removed', 'not_found'])
    expect((await memberRow(owner, at.projectId, person)).active).toBe(true)
  })

  it('both take the same person out: one event, one operation', async () => {
    const { at, second } = await owners()
    const person = await memberOf(app, owner, at, { roles: ['viewer'] })
    expect(await race(removing(at, at.boss, person), removing(at, second, person))).toEqual([
      'removed',
      'removed',
    ])
    expect(await storedEvents(owner, at.accountId)).toHaveLength(1)
    expect(await membershipOperations(owner, at.projectId)).toHaveLength(1)
  })

  it('an owner gives themselves a role twice at once: one membership', async () => {
    const at = await installedFirm(app)
    const second = await addSecondOwner(app, owner, at.accountId)
    const joining: Call = (client) => projectJoin(client, second.token, at.projectId, ['viewer'])
    expect(await race(joining, joining)).toEqual(['joined', 'already_member'])
    expect(await membershipOperations(owner, at.projectId)).toHaveLength(1)
  })
})

describe('against the undoing of an installation', () => {
  interface Undo {
    readonly at: Firm
    readonly rows: Awaited<ReturnType<typeof install>>
    readonly call: Call
    readonly outcome: string
  }

  /** Somebody who can come in: a former member, or an owner who is in no project. */
  async function prepare(who: 'member' | 'owner'): Promise<Undo> {
    const at = await newFirm(app)
    const rows = await install(app, at.boss, at, { roles: ROLES })
    if (who === 'owner') {
      const second = await addSecondOwner(app, owner, at.accountId)
      const call: Call = (c) => projectJoin(c, second.token, at.projectId, ['viewer'])
      return { at, rows, call, outcome: 'joined' }
    }
    const partyId = await newParty(app, at, 'client')
    const person = await memberOf(app, owner, at, { roles: ['viewer'], active: false })
    const member = await memberId(owner, at.projectId, person)
    const { token } = at.boss
    const call: Call = (c) => memberSet(c, token, at.projectId, member, ['viewer'], partyId, false)
    return { at, rows, call, outcome: 'updated' }
  }

  it.each(['member', 'owner'] as const)(
    'the undo waits for a %s coming in and then sees them',
    async (who) => {
      const { at, rows, call, outcome } = await prepare(who)
      const [comer, reverter] = await Promise.all([db.app(), db.app()])
      try {
        await comer.query('begin')
        expect(await call(comer)).toBe(outcome)
        await beginScope(reverter, at)
        const pid = await backendPid(reverter)
        const lock = installLock(reverter, at.boss.token, at.projectId)
        await untilWaiting(owner, pid)
        await comer.query('commit')
        expect(await lock).toMatchObject({ outcome: 'locked' })
        const revertId = await writeRevert(reverter, at.boss, at, rows)
        const cleared = await uninstallRoles(reverter, at.boss.token, at.projectId, revertId)
        // An owner does not stop it; their new roles are cleared with the others.
        expect(cleared).toMatchObject(
          who === 'member' ? { outcome: 'in_use' } : { outcome: 'cleared', roles_cleared: 2 },
        )
        await reverter.query('rollback')
      } finally {
        await Promise.all([comer.end(), reverter.end()])
      }
    },
  )

  it.each(['member', 'owner'] as const)(
    'a %s coming in waits for a running undo and is refused: setup_pending',
    async (who) => {
      const { at, rows, call } = await prepare(who)
      const [reverter, comer] = await Promise.all([db.app(), db.app()])
      try {
        await beginScope(reverter, at)
        expect(await installLock(reverter, at.boss.token, at.projectId)).toMatchObject({
          outcome: 'locked',
        })
        const pid = await backendPid(comer)
        const waiting = call(comer)
        await untilWaiting(owner, pid)
        const revertId = await writeRevert(reverter, at.boss, at, rows)
        await uninstallRoles(reverter, at.boss.token, at.projectId, revertId)
        await reverter.query('commit')
        expect(await waiting).toBe('setup_pending')
      } finally {
        await Promise.all([reverter.end(), comer.end()])
      }
    },
  )
})

describe('the locks', () => {
  /** The rows of these tables another connection could not lock at once with this strength. */
  const held = async (strength: string, ...ids: readonly string[]): Promise<readonly string[]> =>
    withClient(db.owner, async (client) => {
      const found: string[] = []
      for (const id of ids) {
        for (const table of ['account', 'project']) {
          const sql = `select 1 from ${table} where id = $1 for ${strength} nowait`
          const code = await codeOf(client, sql, [id])
          if (code !== 'ok' && code !== LOCK_NOT_AVAILABLE) throw new Error(`probe: ${code}`)
          if (code !== 'ok') found.push(id)
        }
      }
      return found
    })

  const WRITERS: [string, (s: Scene, by: User) => Call][] = [
    ['app_project_member_set', (s, by) => setting(s, by, true)],
    ['app_project_member_deactivate', ending],
    [
      'app_project_join',
      (s, by) => (client) => projectJoin(client, by.token, s.at.projectId, ['viewer']),
    ],
    ['app_account_person_remove', (s, by) => removing(s.at, by, s.person)],
  ]

  it.each(WRITERS)('%s: a refused caller locks nothing and waits for nothing', async (_n, call) => {
    const s = await scene()
    const { accountId, projectId } = s.at
    const stranger = await newUserWithSession(app)
    const clerk = await newUserWithSession(app)
    await addAccountMember(owner, accountId, clerk.id, 'member')
    const second = await addSecondOwner(app, owner, accountId)
    await withClient(db.app, async (client) => {
      for (const user of [stranger, clerk, s.person]) {
        await client.query('begin')
        expect(await call(s, user)(client)).toMatch(/^(not_found|forbidden)$/)
        expect(await held('update', accountId, projectId)).toEqual([])
        await client.query('rollback')
      }
      await withClient(db.owner, async (holder) => {
        await holder.query('begin')
        await holder.query('select 1 from account where id = $1 for update', [accountId])
        await holder.query('select 1 from project where id = $1 for update', [projectId])
        await client.query(`set lock_timeout = '500ms'`)
        for (const user of [stranger, clerk, s.person]) {
          expect(await call(s, user)(client)).toMatch(/^(not_found|forbidden)$/)
        }
        // Control: an owner does wait.
        const waited = await call(s, second)(client).catch((e: unknown) => e)
        expect(waited).toMatchObject({ code: LOCK_NOT_AVAILABLE })
        await holder.query('rollback')
      })
      // Control: an owner's call holds the project against writers until its transaction ends.
      await client.query('begin')
      expect(await call(s, second)(client)).toMatch(/^(updated|deactivated|joined|removed)$/)
      expect(await held('share', projectId)).toEqual([projectId])
      expect(await held('key share', accountId, projectId)).toEqual([])
      const account = await held('share', accountId)
      expect(account).toEqual(call === WRITERS[3]?.[1] ? [accountId] : [])
      expect(await held('no key update', accountId)).toEqual([accountId])
      await client.query('rollback')
    })
  })

  it('a removal locks the projects where something ends, by id, and no other', async () => {
    const s = await scene()
    const [second, third, untouched, left] = [
      await sibling(app, s.at),
      await sibling(app, s.at),
      await sibling(app, s.at),
      await sibling(app, s.at),
    ]
    for (const place of [third, second, left]) {
      await addProjectMember(owner, place.projectId, s.person.id, ['viewer'])
    }
    await setProjectMemberActive(owner, left.projectId, s.person.id, false)
    const affected = [s.at, second, third].map((p) => p.projectId).toSorted()
    const [first = '', middle = '', last = ''] = affected
    const [holder, client] = await Promise.all([db.owner(), db.app()])
    try {
      await holder.query('begin')
      await holder.query('select 1 from project where id = $1 for share', [middle])
      await client.query('begin')
      const pid = await backendPid(client)
      const waiting = removing(s.at, s.at.boss, s.person)(client)
      await untilWaiting(owner, pid)
      expect(await held('share', first, last)).toEqual([first])
      await holder.query('commit')
      expect(await waiting).toBe('removed')
      const all = [...affected, untouched.projectId, left.projectId]
      expect(await held('share', ...all)).toEqual(affected)
      await client.query('commit')
    } finally {
      await Promise.all([holder.end(), client.end()])
    }
  })
})
