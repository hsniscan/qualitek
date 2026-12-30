// The demo project at the same moment as something else (decision 0026 §5, part S-4a), on two real
// connections and in both orders. After every race: at most one demo project that is not deleted, no
// cap passed, no ordinary project deleted, and nothing new in the deleted one. That no two of the
// paths lock each other out is in scope-deadlocks.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  DEMO_CODE,
  PROJECTS_PER_ACCOUNT,
  demoDelete,
  demoOpen,
  demoReady,
  newDemo,
  projectCreate,
  projectDelete,
  projectRow,
} from './helpers/accounts.ts'
import type { DemoArgs, User } from './helpers/accounts.ts'
import { listProjectTables } from './helpers/catalog.ts'
import {
  install,
  installLock,
  installRoles,
  setDefinition,
  writeInstallRows,
  writeRecord,
} from './helpers/install.ts'
import { openLane } from './helpers/lock-paths.ts'
import type { Lane } from './helpers/lock-paths.ts'
import { addSecondOwner, newFirm, ownerRemove } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, memberOf, partyAdd } from './helpers/people.ts'
import { memberRow, personRemove } from './helpers/people-members.ts'
import { call, inScope, raceOn } from './helpers/races.ts'
import type { Act } from './helpers/races.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let lanes: readonly [Lane, Lane]
let tables: readonly string[]

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  lanes = [await openLane(db), await openLane(db)]
  tables = await listProjectTables(owner)
})

afterAll(async () => {
  for (const lane of lanes) await lane.end()
  await teardown([app, owner], db)
})

const race = (first: Act, second: Act): Promise<readonly [unknown, unknown]> =>
  raceOn(owner, lanes, first, second)

const opening = (at: Firm, a: DemoArgs = {}, by: User = at.boss): Act =>
  call((c) => demoOpen(c, by.token, at.accountId, a).then((r) => r.outcome))
const deleting = (at: Firm, demo: string): Act =>
  call((c) => demoDelete(c, at.boss.token, at.accountId, demo).then((r) => r.outcome))
const creating = (at: Firm, a: { id?: string; code?: string } = {}): Act =>
  call((c) => projectCreate(c, at.boss.token, at.accountId, a).then((r) => r.outcome))

interface State {
  /** The demo projects that are not deleted. */
  readonly demos: readonly string[]
  readonly ordinary: number
  readonly ordinaryDeleted: number
}
async function state(accountId: string): Promise<State> {
  const r = await owner.query<{ id: string; demo: boolean; deleted: boolean }>(
    `select id, demo_sample is not null as demo, deleted_at is not null as deleted
       from project where account_id = $1`,
    [accountId],
  )
  return {
    demos: r.rows.filter((p) => p.demo && !p.deleted).map((p) => p.id),
    ordinary: r.rows.filter((p) => !p.demo && !p.deleted).length,
    ordinaryDeleted: r.rows.filter((p) => !p.demo && p.deleted).length,
  }
}
const isDeleted = async (projectId: string): Promise<boolean> =>
  (await owner.query('select 1 from project where id = $1 and deleted_at is not null', [projectId]))
    .rowCount === 1

/** Every row of the project, by table. */
async function rowsOf(projectId: string): Promise<Readonly<Record<string, number>>> {
  const found: Record<string, number> = {}
  for (const table of tables) {
    const r = await owner.query<{ n: number }>(
      `select count(*)::int as n from ${table} where project_id = $1`,
      [projectId],
    )
    found[table] = r.rows[0]?.n ?? -1
  }
  return found
}

interface Scene {
  readonly at: Firm
  readonly second: User
  readonly demo: string
  /** The demo project as a place. */
  readonly here: Firm
}
async function withDemo(installed = true): Promise<Scene> {
  const at = await newFirm(app)
  const second = await addSecondOwner(app, owner, at.accountId)
  const demo = await newDemo(app, at.boss, at.accountId)
  const here = { ...at, projectId: demo }
  if (installed) await install(app, at.boss, here, { schema_version: 1, roles: ROLES })
  return { at, second, demo, here }
}

describe('two openings', () => {
  it.each(['the same person', 'another owner'])('%s: one project, shown to both', async (who) => {
    const at = await newFirm(app)
    const second = await addSecondOwner(app, owner, at.accountId)
    const by = who === 'another owner' ? second : at.boss
    for (const [one, two] of [
      [at.boss, by],
      [by, at.boss],
    ] as const) {
      const [first, next] = [randomUUID(), randomUUID()]
      const answers = await race(opening(at, { id: first }, one), opening(at, { id: next }, two))
      expect(answers).toEqual(['created', 'demo_exists'])
      expect(await state(at.accountId)).toMatchObject({ demos: [first], ordinary: 1 })
      await demoDelete(app, at.boss.token, at.accountId, first)
    }
  })

  it('one request twice: one project, and both have it', async () => {
    const at = await newFirm(app)
    const id = randomUUID()
    expect(await race(opening(at, { id }), opening(at, { id }))).toEqual(['created', 'replayed'])
    expect(await state(at.accountId)).toMatchObject({ demos: [id] })
  })
})

describe('starting over, twice', () => {
  it.each(['first', 'second'])(
    'two owners, %s: the other one is shown the new project',
    async (o) => {
      const { at, second, demo } = await withDemo(false)
      const [mine, theirs] = [randomUUID(), randomUUID()]
      const acts = [
        opening(at, { id: mine, old: demo }),
        opening(at, { id: theirs, old: demo }, second),
      ] as const
      const answers = await (o === 'first' ? race(acts[0], acts[1]) : race(acts[1], acts[0]))
      expect(answers).toEqual(['created', 'demo_exists'])
      const { demos, ordinary } = await state(at.accountId)
      expect(demos).toEqual([o === 'first' ? mine : theirs])
      expect(ordinary).toBe(1)
      expect(await isDeleted(demo)).toBe(true)
    },
  )

  it('one request twice: the old one is deleted once and one is opened', async () => {
    const { at, demo } = await withDemo(false)
    const again = opening(at, { id: randomUUID(), old: demo })
    expect(await race(again, again)).toEqual(['created', 'replayed'])
    expect((await state(at.accountId)).demos).toHaveLength(1)
  })
})

describe('starting over or opening, and an ordinary project is opened', () => {
  it.each(['demo first', 'project first'])('the last place, %s: both are opened', async (order) => {
    const { at, demo } = await withDemo(false)
    for (let i = 2; i < PROJECTS_PER_ACCOUNT; i += 1) {
      await projectRow(owner, at.boss.id, at.accountId)
    }
    const [open, create] = [opening(at, { old: demo }), creating(at)]
    const answers = await (order === 'demo first' ? race(open, create) : race(create, open))
    expect(answers).toEqual(['created', 'created'])
    // Full now: the demo project still opens, the ordinary one does not.
    const [{ demos }, more] = [await state(at.accountId), creating(at)]
    const again = opening(at, { old: demos[0] ?? null })
    expect(await (order === 'demo first' ? race(again, more) : race(more, again))).toEqual(
      order === 'demo first' ? ['created', 'limit_reached'] : ['limit_reached', 'created'],
    )
    const end = await state(at.accountId)
    expect(end.demos).toHaveLength(1)
    expect(end).toMatchObject({ ordinary: PROJECTS_PER_ACCOUNT, ordinaryDeleted: 0 })
  })

  it.each(['demo first', 'project first'])('one code for both, %s', async (order) => {
    const at = await newFirm(app)
    const [open, create] = [opening(at), creating(at, { code: DEMO_CODE })]
    const answers = await (order === 'demo first' ? race(open, create) : race(create, open))
    expect(answers).toEqual(
      order === 'demo first' ? ['created', 'code_taken'] : ['created', 'created'],
    )
    const r = await owner.query<{ demo: boolean }>(
      `select demo_sample is not null as demo from project where account_id = $1 and code = $2`,
      [at.accountId, DEMO_CODE],
    )
    expect(r.rows).toEqual([{ demo: order === 'demo first' }])
  })

  it.each(['demo first', 'project first'])(
    'one id for both, in one account, %s: the second is a conflict',
    async (order) => {
      const { at, demo } = await withDemo(false)
      const id = randomUUID()
      const [open, create] = [opening(at, { id, old: demo }), creating(at, { id })]
      const answers = await (order === 'demo first' ? race(open, create) : race(create, open))
      expect(answers).toEqual(['created', 'conflict'])
      expect((await state(at.accountId)).demos).toEqual([order === 'demo first' ? id : demo])
      expect(await isDeleted(demo)).toBe(order === 'demo first')
    },
  )

  // No lock is common to two accounts: the second waits in the primary key.
  it.each(['demo first', 'project first'])(
    'one id for both, in two accounts, %s: a conflict deletes nothing',
    async (order) => {
      const { at, demo } = await withDemo()
      const other = await newFirm(app)
      const before = await rowsOf(demo)
      const id = randomUUID()
      const [open, create] = [opening(at, { id, old: demo }), creating(other, { id })]
      const answers = await (order === 'demo first' ? race(open, create) : race(create, open))
      expect(answers).toEqual(['created', 'conflict'])
      expect((await state(at.accountId)).demos).toEqual([order === 'demo first' ? id : demo])
      expect(await isDeleted(demo)).toBe(order === 'demo first')
      expect(await rowsOf(demo)).toEqual(before)
      expect((await state(other.accountId)).ordinary).toBe(order === 'demo first' ? 1 : 2)
    },
  )
})

/** What writes into the demo project: how, what it answers first, and what it answers too late. */
interface Writer {
  readonly s: Scene
  readonly act: Act
  readonly done: unknown
  readonly refused: unknown
}
const WRITERS: Readonly<Record<string, () => Promise<Writer>>> = {
  'a record is written': async () => {
    const s = await withDemo()
    const act = inScope(s.here, { projectLock: 'share' }, async (c, definition) => {
      if (definition === null) return 'no definition'
      await writeRecord(c, s.at.boss, s.here, definition)
      return 'written'
    })
    return { s, act, done: 'written', refused: 'no access' }
  },
  'a party is added': async () => {
    const s = await withDemo()
    const act = inScope(s.here, {}, (c) =>
      partyAdd(c, s.at.boss.token, s.demo, { name: 'Yeni Taraf' }),
    )
    return { s, act, done: 'created', refused: 'not_found' }
  },
  'packages are installed': async () => {
    const s = await withDemo(false)
    const act = inScope(s.here, {}, async (c) => {
      const lock = await installLock(c, s.at.boss.token, s.demo)
      if (lock.outcome !== 'locked') return lock.outcome
      const { patchId } = await writeInstallRows(c, s.at.boss, s.here, {
        schema_version: 1,
        roles: ROLES,
      })
      const set = await setDefinition(c, s.at.boss.token, s.demo, patchId)
      await installRoles(c, s.at.boss.token, s.demo, patchId)
      return set
    })
    return { s, act, done: 'activated', refused: 'not_found' }
  },
}

describe.each(Object.entries(WRITERS))('%s', (_what, make) => {
  /** Both ways that delete the demo project. */
  const WAYS: Readonly<Record<string, readonly [(s: Scene) => Act, string]>> = {
    'started over': [({ at, demo }) => opening(at, { old: demo }), 'created'],
    deleted: [({ at, demo }) => deleting(at, demo), 'deleted'],
  }

  it.each(Object.entries(WAYS))('first, then %s: it is waited for', async (_way, [way, answer]) => {
    const { s, act, done } = await make()
    const before = await rowsOf(s.demo)
    expect(await race(act, way(s))).toEqual([done, answer])
    expect(await rowsOf(s.demo)).not.toEqual(before)
    expect(await isDeleted(s.demo)).toBe(true)
  })

  it.each(Object.entries(WAYS))('%s first: nothing is written', async (_way, [way, answer]) => {
    const { s, act, refused } = await make()
    const before = await rowsOf(s.demo)
    expect(await race(way(s), act)).toEqual([answer, refused])
    expect(await rowsOf(s.demo)).toEqual(before)
    expect((await state(s.at.accountId)).demos).toHaveLength(answer === 'created' ? 1 : 0)
  })
})

describe('starting over, and', () => {
  it.each(['first', 'second'])('a person is taken out of the account, %s', async (order) => {
    const { at, demo, here } = await withDemo()
    const person = await memberOf(app, owner, here, { roles: ['viewer'] })
    const take = call((c) =>
      personRemove(c, at.boss.token, at.accountId, person.id).then((r) => [r.outcome, r.projects]),
    )
    const over = opening(at, { old: demo })
    const answers = await (order === 'first' ? race(take, over) : race(over, take))
    expect(answers).toEqual(
      order === 'first' ? [['removed', 1], 'created'] : ['created', ['removed', 1]],
    )
    expect(await isDeleted(demo)).toBe(true)
    expect((await state(at.accountId)).demos).toHaveLength(1)
    expect((await memberRow(owner, demo, person)).active).toBe(false)
  })

  it('the owner who asks is taken out first: not_found, and the old one stays', async () => {
    const { at, second, demo } = await withDemo(false)
    const remove = call((c) =>
      ownerRemove(c, at.boss.token, at.accountId, second.id).then((r) => r.outcome),
    )
    const over = opening(at, { old: demo }, second)
    expect(await race(remove, over)).toEqual(['removed', 'not_found'])
    expect((await state(at.accountId)).demos).toEqual([demo])
  })

  it('the old one is marked ready, before and after', async () => {
    const [one, two] = [await withDemo(), await withDemo()]
    const ready = ({ at, demo }: Scene): Act =>
      call((c) => demoReady(c, at.boss.token, at.accountId, demo))
    const over = ({ at, demo }: Scene): Act => opening(at, { old: demo })
    expect(await race(ready(one), over(one))).toEqual(['ready', 'created'])
    expect(await race(over(two), ready(two))).toEqual(['created', 'not_found'])
    const r = await owner.query('select 1 from project where id = $1 and demo_ready_at is null', [
      two.demo,
    ])
    expect(r.rowCount).toBe(1)
  })

  it('the old one is deleted, before and after', async () => {
    const [one, two] = [await withDemo(false), await withDemo(false)]
    const over = ({ at, demo }: Scene): Act => opening(at, { old: demo })
    expect(await race(deleting(one.at, one.demo), over(one))).toEqual(['deleted', 'created'])
    expect(await race(over(two), deleting(two.at, two.demo))).toEqual(['created', 'deleted'])
    for (const { at, demo } of [one, two]) {
      const { demos } = await state(at.accountId)
      expect(demos).toHaveLength(1)
      expect(demos).not.toContain(demo)
    }
  })

  it('an ordinary project is deleted, before and after: each deletes its own', async () => {
    for (const order of ['first', 'second']) {
      const { at, demo } = await withDemo(false)
      const remove = call((c) =>
        projectDelete(c, at.boss.token, at.accountId, at.projectId).then((r) => r.outcome),
      )
      const over = opening(at, { old: demo })
      const answers = await (order === 'first' ? race(remove, over) : race(over, remove))
      expect(answers.toSorted()).toEqual(['created', 'deleted'])
      expect(await state(at.accountId)).toMatchObject({ ordinary: 0, ordinaryDeleted: 1 })
    }
  })
})
