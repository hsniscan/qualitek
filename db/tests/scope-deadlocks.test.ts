// Two paths that lock an account or a project row, at the same moment, never lock each other out
// (decision 0011 §4, the lock table; decision 0018 for the turn of the project, which comes between
// the two rows): what each of them holds, and pairs of them on two connections,
// in both orders. The order is made with locks and barriers, never with time.
// Not every pair: on these two rows, what two paths do to each other follows from the locks they
// hold, so each path meets one path of every kind of locking there is, and itself. A new path adds
// pairs with the kinds, not with all the others. The rows below a project (parties, invitations,
// members) are not in the kinds; for them each path is shown to lock none before the project's.
import type pg from 'pg'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { codeOf } from './helpers/auth.ts'
import { pointAt } from './helpers/install.ts'
import {
  LOCK_PATHS,
  gate,
  inDemoProject,
  inSecondProject,
  lockScene,
  openLane,
  walk,
} from './helpers/lock-paths.ts'
import type { Gate, Lane, LockPath, LockScene, RowLock, Turn } from './helpers/lock-paths.ts'
import { turnsOf } from './helpers/turns.ts'
import { LOCK_NOT_AVAILABLE } from './helpers/people-members.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let holder: pg.Client
let lanes: readonly [Lane, Lane] | undefined
let scene: LockScene
/** The same people in another project of the same account. */
let second: LockScene
/** And in its demo project. */
let demo: LockScene

const lane = (i: 0 | 1): Lane => {
  if (lanes === undefined) throw new Error('lanes not ready')
  return lanes[i]
}

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  holder = await db.owner()
  const app = await db.app()
  scene = await lockScene(app, owner)
  second = await inSecondProject(app, owner, scene)
  // Of another account: taking a person out of the first one locks two projects, not three.
  demo = await inDemoProject(app, owner, await lockScene(app, owner))
  await app.end()
  lanes = [await openLane(db), await openLane(db)]
})

afterAll(async () => {
  for (const l of lanes ?? []) await l.end()
  await teardown([holder, owner], db)
})

const PATHS: readonly (readonly [string, LockPath])[] = Object.entries(LOCK_PATHS)

/** A path and the project it is walked in. */
interface Step {
  readonly path: LockPath
  readonly at: LockScene
}

const here = (path: LockPath): Step => ({ path, at: scene })

/** One path under way: where it has come to, and the gates it stops at. */
interface Walk {
  readonly result: Promise<string>
  readonly act: Gate
  readonly end: Gate
  /** Resolves when it stands at that gate, waits for a lock, was refused the turn or is over. */
  readonly standsAt: (where: 'act' | 'end') => Promise<void>
}

/** Every walk of the running test: a failed one must not keep its connection from the next. */
let underWay: Walk[] = []
afterEach(async () => {
  await holder.query('rollback')
  for (const w of underWay) {
    w.act.open()
    w.end.open()
  }
  await Promise.allSettled(underWay.map((w) => w.result))
  underWay = []
})

function start(l: Lane, { path, at }: Step): Walk {
  const [act, end] = [gate(), gate()]
  const reached = new Set<string>()
  const pause = (where: 'act' | 'end') => (): Promise<void> => {
    reached.add(where)
    return (where === 'act' ? act : end).opened
  }
  // A write waits for its turn in the database from the first moment: in memory it holds nothing and
  // could lock nobody out. Of two writes on one project the second has no place and asks again.
  const result = walk(
    l,
    path,
    at,
    { beforeAct: pause('act'), beforeEnd: pause('end') },
    { limitMs: 60_000, queueAfterMs: 0, onBusy: () => reached.add('refused') },
  ).finally(() => reached.add('over'))
  const standsAt = async (where: 'act' | 'end'): Promise<void> => {
    for (let i = 0; i < 2000; i += 1) {
      if (reached.has(where) || reached.has('refused') || reached.has('over')) return
      const r = await owner.query<{ waiting: boolean }>(
        `select wait_event_type = 'Lock' as waiting from pg_stat_activity where pid = $1`,
        [l.pid],
      )
      if (r.rows[0]?.waiting === true) return
      await new Promise((resolve) => setTimeout(resolve, 1))
    }
    throw new Error(`never came to ${where}`)
  }
  const started: Walk = { result, act, end, standsAt }
  underWay = [...underWay, started]
  return started
}

/** Both open their scopes, then both do their work: what the scope locked meets the function. */
async function sideBySide(first: Step, next: Step): Promise<readonly string[]> {
  const one = start(lane(0), first)
  await one.standsAt('act')
  const two = start(lane(1), next)
  await two.standsAt('act')
  one.act.open()
  await one.standsAt('end')
  two.act.open()
  await two.standsAt('end')
  one.end.open()
  two.end.open()
  return Promise.all([one.result, two.result])
}

/** What two walks are stopped at: a row, or the turn of a project. */
type Stop = 'account' | 'project' | 'turn'
const STOP: Readonly<Record<Stop, string>> = {
  account: 'select 1 from account where id = $1 for update',
  project: 'select 1 from project where id = $1 for update',
  turn: 'select pg_advisory_xact_lock(app_project_lock_key($1))',
}

/**
 * Both run into the same lock, in this order, and are let go together: whichever lock comes after
 * that one is taken while the other walk is on its way.
 */
async function behind(stop: Stop, id: string, first: Step, next: Step): Promise<readonly string[]> {
  await holder.query('begin')
  await holder.query(STOP[stop], [id])
  const walks: Walk[] = []
  for (const [i, step] of [first, next].entries()) {
    const w = start(lane(i === 0 ? 0 : 1), step)
    walks.push(w)
    w.act.open()
    await w.standsAt('end')
  }
  await holder.query('rollback')
  for (const w of walks) w.end.open()
  return Promise.all(walks.map((w) => w.result))
}

/** The locks of a path, as one word: paths with the same word are of one kind. */
const kindOf = (path: LockPath): string =>
  [
    path.account,
    path.turn,
    path.project,
    path.secondProject ?? 'none',
    path.demoProject ?? 'none',
  ].join(' / ')

/** The first path of every kind. */
const KINDS: ReadonlySet<LockPath> = new Set(
  new Map(PATHS.toReversed().map(([, path]) => [kindOf(path), path])).values(),
)

/** Both orders are in it: each path first with every kind, and every kind first with each path. */
const PAIRS = PATHS.flatMap(([one, first]) =>
  PATHS.filter(([, next]) => first === next || KINDS.has(first) || KINDS.has(next)).map(
    ([two, next]) => [one, two, first, next] as const,
  ),
)

const STRENGTHS = ['key share', 'share', 'no key update', 'update'] as const
/** The lock that is held, told from the weakest one that is refused. */
const HELD: Readonly<Record<(typeof STRENGTHS)[number], RowLock>> = {
  'key share': 'update',
  share: 'no key update',
  'no key update': 'share',
  update: 'key share',
}
const heldOn = async (table: 'account' | 'project', id: string): Promise<RowLock> => {
  for (const strength of STRENGTHS) {
    const code = await codeOf(
      holder,
      `select 1 from ${table} where id = $1 for ${strength} nowait`,
      [id],
    )
    if (code === LOCK_NOT_AVAILABLE) return HELD[strength]
    if (code !== 'ok') throw new Error(`probe: ${code}`)
  }
  return 'none'
}

/** The turns a path has, by project; one that has none has no other advisory lock either. */
const turnsBy = (
  turn: Turn,
  inSecond: Turn = 'none',
  inDemo: Turn = 'none',
): Readonly<Record<string, Turn>> => ({
  ...(turn === 'none' ? {} : { [scene.at.projectId]: turn }),
  ...(inSecond === 'none' ? {} : { [second.at.projectId]: inSecond }),
  ...(inDemo === 'none' ? {} : { [scene.demo]: inDemo }),
})

describe('what each path holds', () => {
  const held = async (): Promise<readonly RowLock[]> => [
    await heldOn('account', scene.at.accountId),
    await heldOn('project', scene.at.projectId),
    await heldOn('project', second.at.projectId),
    await heldOn('project', scene.demo),
  ]
  const turns = (): Promise<Readonly<Record<string, string>>> =>
    turnsOf(owner, lane(0).pid, [scene.at.projectId, second.at.projectId, scene.demo])

  it.each(PATHS)('%s', async (_name, path) => {
    const w = start(lane(0), here(path))
    await w.standsAt('act')
    // Only a route that writes records comes to its handler with the project locked.
    expect(await held()).toEqual([
      'none',
      path.scope === 'record' ? 'share' : 'none',
      'none',
      'none',
    ])
    expect(await turns()).toEqual(turnsBy(path.scope === 'record' ? 'shared' : 'none'))
    w.act.open()
    await w.standsAt('end')
    expect(await held()).toEqual([
      path.account,
      path.project,
      path.secondProject ?? 'none',
      path.demoProject ?? 'none',
    ])
    // The turn of every project whose row is locked, and no other.
    const inSecond = path.secondProject === undefined ? 'none' : path.turn
    const inDemo = path.demoProject === undefined ? 'none' : 'exclusive'
    expect(await turns()).toEqual(turnsBy(path.turn, inSecond, inDemo))
    w.end.open()
    expect(await w.result).toBe(path.outcome)
    // It ends with the transaction: the next request on this connection does not have it.
    expect(await turns()).toEqual({})
  })

  it('whoever locks the project row has the turn, alone for a change', () => {
    for (const [name, path] of PATHS) {
      const turn = { none: 'none', share: 'shared', 'no key update': 'exclusive' } as const
      expect(path.turn, name).toBe(turn[path.project as keyof typeof turn])
    }
  })

  it('every function of the application role that can lock has its path', async () => {
    // These write, but lock no account or project row, unless as every row that names its project does:
    // that keeps nobody waiting (view-preference.test.ts).
    const others = [
      ...['app_account_create', 'app_invitation_preview', 'app_view_preference_write'],
      // Waits for no lock: a project somebody holds is passed over (project-purge.test.ts).
      'app_project_purge_step',
    ]
    const r = await owner.query<{ name: string }>(
      `select p.proname as name from pg_proc p
        where p.pronamespace = 'public'::regnamespace and p.proname like 'app\\_%'
          and p.provolatile = 'v' and has_function_privilege($1, p.oid, 'execute')`,
      [db.appConfig.user],
    )
    const walked = PATHS.flatMap(([, path]) => path.functions)
    expect(r.rows.map((row) => row.name).toSorted()).toEqual(
      [...new Set([...walked, ...others])].toSorted(),
    )
  })
})

// Two paths that both have the project's row first cannot meet in another order on what is below it.
describe('waiting for the project, a path holds nothing below it', () => {
  it.each(PATHS.filter(([, path]) => path.turn !== 'none'))(
    '%s: waiting for the turn, not the project row either',
    async (_name, path) => {
      const { projectId } = scene.at
      await holder.query('begin')
      await holder.query(STOP.turn, [projectId])
      const w = start(lane(0), here(path))
      w.act.open()
      await w.standsAt('end')
      const free = await holder.query('select 1 from project where id = $1 for update nowait', [
        projectId,
      ])
      expect(free.rowCount).toBe(1)
      await holder.query('rollback')
      w.end.open()
      expect(await w.result).toBe(path.outcome)
    },
  )
  const BELOW = ['party', 'invitation', 'project_member'] as const

  it.each(PATHS.filter(([, path]) => path.project !== 'none'))('%s', async (_name, path) => {
    const { projectId } = scene.at
    await holder.query('begin')
    await holder.query('select 1 from project where id = $1 for update', [projectId])
    const w = start(lane(0), here(path))
    w.act.open()
    await w.standsAt('end')
    for (const table of BELOW) {
      const all = await holder.query(`select id from ${table} where project_id = $1`, [projectId])
      const free = await holder.query(
        `select id from ${table} where project_id = $1 for update skip locked`,
        [projectId],
      )
      expect(all.rowCount, table).toBeGreaterThan(0)
      expect(free.rowCount, table).toBe(all.rowCount)
    }
    await holder.query('rollback')
    w.end.open()
    expect(await w.result).toBe(path.outcome)
  })
})

describe('no deadlock', () => {
  it('the pairs hold every path with every kind of locking, in both orders', () => {
    // The table of decision 0011 §4 has five: a record, people and installations, taking a person
    // out of the account, deleting a project and opening it again, and the account alone; and the
    // sixth is what is done to the demo project of the account (0037), which is another row.
    expect(KINDS.size).toBe(6)
    for (const [name, path] of PATHS) {
      for (const kind of KINDS) {
        for (const [first, next] of [
          [path, kind],
          [kind, path],
        ]) {
          expect(
            PAIRS.some(([, , a, b]) => a === first && b === next),
            name,
          ).toBe(true)
        }
      }
    }
  })

  it.each(PAIRS)('%s, and %s', async (_one, _two, first, next) => {
    const [a, b] = [here(first), here(next)]
    const both = [first.outcome, next.outcome]
    const { accountId, projectId } = scene.at
    expect(await sideBySide(a, b), 'both in their scopes').toEqual(both)
    expect(await behind('account', accountId, a, b), 'behind the account').toEqual(both)
    expect(await behind('turn', projectId, a, b), 'behind the turn').toEqual(both)
    expect(await behind('project', projectId, a, b), 'behind the project').toEqual(both)
  })
})

describe('taking a person out of an account, which locks two projects', () => {
  const removal = 'a person is taken out of the account'
  const others = ['a record is written', 'a member is taken out', removal]

  it.each(others)('and %s, in either project and either order', async (name) => {
    const [out, other] = [LOCK_PATHS[removal], LOCK_PATHS[name]]
    if (out === undefined || other === undefined) throw new Error('no such path')
    const locks = [
      ['account', scene.at.accountId],
      ['project', scene.at.projectId],
      ['project', second.at.projectId],
      ['turn', scene.at.projectId],
      ['turn', second.at.projectId],
    ] as const
    for (const at of [scene, second]) {
      for (const [first, next] of [
        [here(out), { path: other, at }],
        [{ path: other, at }, here(out)],
      ] as const) {
        const both = [first.path.outcome, next.path.outcome]
        expect(await sideBySide(first, next)).toEqual(both)
        for (const [stop, id] of locks) expect(await behind(stop, id, first, next)).toEqual(both)
      }
    }
  })
})

// Everywhere above, what runs beside them is in an ordinary project of the account. Here it is in the
// demo project that is started over, finished or deleted.
describe('the demo project itself', () => {
  const ON_DEMO = PATHS.filter(([, path]) => path.demoProject !== undefined)
  const inIt = [
    'a record is written',
    'packages are installed',
    'a member is taken out',
    'a person is taken out of the account',
    ...ON_DEMO.map(([name]) => name),
  ]

  it.each(ON_DEMO)(
    '%s: waiting for the turn, it does not hold the project row',
    async (_n, path) => {
      await holder.query('begin')
      await holder.query(STOP.turn, [demo.demo])
      const w = start(lane(0), { path, at: demo })
      w.act.open()
      await w.standsAt('end')
      const free = await holder.query('select 1 from project where id = $1 for update nowait', [
        demo.demo,
      ])
      expect(free.rowCount).toBe(1)
      await holder.query('rollback')
      w.end.open()
      expect(await w.result).toBe(path.outcome)
    },
  )

  it.each(ON_DEMO.flatMap(([name]) => inIt.map((other) => [name, other] as const)))(
    '%s, and %s, in either order',
    async (name, other) => {
      const [path, beside] = [LOCK_PATHS[name], LOCK_PATHS[other]]
      if (path === undefined || beside === undefined) throw new Error('no such path')
      const [a, b] = [
        { path, at: demo },
        { path: beside, at: demo },
      ]
      for (const [first, next] of [
        [a, b],
        [b, a],
      ] as const) {
        const both = [first.path.outcome, next.path.outcome]
        expect(await sideBySide(first, next)).toEqual(both)
        for (const [stop, id] of [
          ['account', demo.at.accountId],
          ['turn', demo.demo],
          ['project', demo.demo],
        ] as const) {
          expect(await behind(stop, id, first, next), stop).toEqual(both)
        }
      }
    },
  )
})

// The scene above has a definition and members, so the two package paths end in a refusal there.
describe('packages that go through', () => {
  it.each([
    ['packages are installed', `role_keys = '{}'`, 'activated'],
    ['an installation is undone', 'active = (user_id = $2)', 'cleared'],
  ])('%s: the same locks', async (name, members, outcome) => {
    const path = LOCK_PATHS[name]
    if (path === undefined) throw new Error('no such path')
    const app = await db.app()
    const at = await lockScene(app, owner)
    await app.end()
    const { accountId, projectId, boss } = at.at
    await owner.query(
      `update project_member set ${members} where project_id = $1 and $2::uuid is not null`,
      [projectId, boss.id],
    )
    if (outcome === 'activated') await pointAt(owner, at.at, null)
    const w = start(lane(0), { path, at })
    w.act.open()
    await w.standsAt('end')
    expect([await heldOn('account', accountId), await heldOn('project', projectId)]).toEqual([
      path.account,
      path.project,
    ])
    expect(await turnsOf(owner, lane(0).pid, [projectId])).toEqual({ [projectId]: path.turn })
    w.end.open()
    expect(await w.result).toBe(outcome)
  })
})
