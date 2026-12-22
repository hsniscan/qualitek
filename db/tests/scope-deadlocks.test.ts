// Any two paths that lock an account or a project row, at the same moment, never lock each other
// out (decision 0011 §4, the lock table): what each of them holds, and every pair of them on two
// connections, in both orders. The order is made with locks and barriers, never with time.
import type pg from 'pg'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { codeOf } from './helpers/auth.ts'
import { LOCK_PATHS, gate, lockScene, openLane, walk } from './helpers/lock-paths.ts'
import type { Gate, Lane, LockPath, LockScene, RowLock } from './helpers/lock-paths.ts'
import { LOCK_NOT_AVAILABLE } from './helpers/people-members.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let holder: pg.Client
let lanes: readonly [Lane, Lane] | undefined
let scene: LockScene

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
  await app.end()
  lanes = [await openLane(db), await openLane(db)]
})

afterAll(async () => {
  for (const l of lanes ?? []) await l.end()
  await teardown([holder, owner], db)
})

const PATHS: readonly (readonly [string, LockPath])[] = Object.entries(LOCK_PATHS)

/** One path under way: where it has come to, and the gates it stops at. */
interface Walk {
  readonly result: Promise<string>
  readonly act: Gate
  readonly end: Gate
  /** Resolves when it stands at that gate, waits for a row lock or is over. */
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

function start(l: Lane, path: LockPath): Walk {
  const [act, end] = [gate(), gate()]
  const reached = new Set<string>()
  const pause = (where: 'act' | 'end') => (): Promise<void> => {
    reached.add(where)
    return (where === 'act' ? act : end).opened
  }
  const result = walk(l, path, scene, {
    beforeAct: pause('act'),
    beforeEnd: pause('end'),
  }).finally(() => reached.add('over'))
  const standsAt = async (where: 'act' | 'end'): Promise<void> => {
    for (let i = 0; i < 2000; i += 1) {
      if (reached.has(where) || reached.has('over')) return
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
async function sideBySide(first: LockPath, second: LockPath): Promise<readonly string[]> {
  const one = start(lane(0), first)
  await one.standsAt('act')
  const two = start(lane(1), second)
  await two.standsAt('act')
  one.act.open()
  await one.standsAt('end')
  two.act.open()
  await two.standsAt('end')
  one.end.open()
  two.end.open()
  return Promise.all([one.result, two.result])
}

/**
 * Both run into the same locked row, in this order, and are let go together: whichever lock comes
 * after that row is taken while the other one is on its way.
 */
async function behind(
  table: 'account' | 'project',
  first: LockPath,
  second: LockPath,
): Promise<readonly string[]> {
  await holder.query('begin')
  const id = table === 'account' ? scene.at.accountId : scene.at.projectId
  await holder.query(`select 1 from ${table} where id = $1 for update`, [id])
  const walks: Walk[] = []
  for (const [i, path] of [first, second].entries()) {
    const w = start(lane(i === 0 ? 0 : 1), path)
    walks.push(w)
    w.act.open()
    await w.standsAt('end')
  }
  await holder.query('rollback')
  for (const w of walks) w.end.open()
  return Promise.all(walks.map((w) => w.result))
}

describe('what each path holds', () => {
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
  const held = async (): Promise<readonly RowLock[]> => [
    await heldOn('account', scene.at.accountId),
    await heldOn('project', scene.at.projectId),
  ]

  it.each(PATHS)('%s', async (_name, path) => {
    const w = start(lane(0), path)
    await w.standsAt('act')
    // Only a route that writes records comes to its handler with the project locked.
    expect(await held()).toEqual(['none', path.scope === 'record' ? 'share' : 'none'])
    w.act.open()
    await w.standsAt('end')
    expect(await held()).toEqual([path.account, path.project])
    w.end.open()
    expect(await w.result).toBe(path.outcome)
  })

  it('every function of the application role that can lock has its path', async () => {
    // These write, but no account or project row is locked by them.
    const others = ['app_account_create', 'app_invitation_preview']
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

describe.each(PATHS)('no deadlock when %s first', (_first, first) => {
  it.each(PATHS)('and %s', async (_second, second) => {
    const both = [first.outcome, second.outcome]
    expect(await sideBySide(first, second), 'both in their scopes').toEqual(both)
    expect(await behind('account', first, second), 'behind the account').toEqual(both)
    expect(await behind('project', first, second), 'behind the project').toEqual(both)
  })
})
