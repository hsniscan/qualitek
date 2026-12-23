// The turn of a project (decision 0018): a write takes it shared, a change takes it alone, and it is
// handed out in the order it was asked for. Real connections; the order comes from the database's
// own list of who has and who waits for a lock (helpers/turns.ts), never from time. What each path
// holds and that no two of them lock each other out is in scope-deadlocks.test.ts.
import { randomUUID } from 'node:crypto'
import { sql } from 'kysely'
import pg from 'pg'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { newProject, newUserWithSession } from './helpers/accounts.ts'
import { LOCK_PATHS, gate, lockScene, openLane, walk } from './helpers/lock-paths.ts'
import type { Gate, Lane, LockScene } from './helpers/lock-paths.ts'
import { backendPid, newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { memberOf, partyUpdate } from './helpers/people.ts'
import { personRemove } from './helpers/people-members.ts'
import { eventually, queueOf, turnsOf, untilQueue } from './helpers/turns.ts'
import { createKysely } from '../src/kysely.ts'
import {
  PROJECT_WAIT,
  ProjectBusyError,
  QUEUE_PLACES,
  RestartScope,
  rowLocksOf,
} from '../src/project-turn.ts'
import type { ProjectWait, RestartReason } from '../src/project-turn.ts'
import { runInProjectScope } from '../src/scope.ts'
import type { ScopedDb } from '../src/scope.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let holder: pg.Client
let app: pg.Client
let lanes: readonly Lane[] = []
let changers: readonly { readonly client: pg.Client; readonly pid: number }[] = []

const lane = (i: number): Lane => {
  const found = lanes[i]
  if (found === undefined) throw new Error('no such lane')
  return found
}

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  holder = await db.owner()
  app = await db.app()
  for (let i = 0; i < 5; i += 1) lanes = [...lanes, await openLane(db)]
  for (let i = 0; i < 3; i += 1) {
    const client = await db.app()
    changers = [...changers, { client, pid: await backendPid(client) }]
  }
})

afterAll(async () => {
  for (const l of lanes) await l.end()
  await teardown([...changers.map((c) => c.client), app, holder, owner], db)
})

/** What the open writes of a test wait for, and the writes: a failed test keeps no connection. */
let gates: readonly Gate[] = []
let running: readonly Promise<unknown>[] = []
afterEach(async () => {
  for (const g of gates) g.open()
  // Together: each may still wait for what another one holds.
  await Promise.all([holder, ...changers.map((c) => c.client)].map((c) => c.query('rollback')))
  await Promise.allSettled(running)
  gates = []
  running = []
})

const newGate = (): Gate => {
  const g = gate()
  gates = [...gates, g]
  return g
}

/** Never the clock, unless the test is about it. */
const LONG: Partial<ProjectWait> = { limitMs: 60_000 }
/** Stays in memory; the other one waits in the database at once. */
const ASKING = { ...LONG, queueAfterMs: 60_000 }
const QUEUEING = { ...LONG, queueAfterMs: 0 }

interface Write {
  readonly result: Promise<string>
  /** How often it was refused, and how often its work ran. */
  readonly count: { refused: number; ran: number }
  readonly refusedTimes: (n: number) => Promise<number>
}

/** A route that writes, on this lane: 'written', or 'no access'. */
function write(
  l: Pick<Lane, 'kysely'>,
  at: Firm,
  wait: Partial<ProjectWait>,
  work: (tx: ScopedDb) => Promise<unknown> = () => Promise.resolve(),
): Write {
  const count = { refused: 0, ran: 0 }
  const request = {
    tokenHash: at.boss.token,
    userId: at.boss.id,
    projectId: at.projectId,
    mode: 'write',
    projectLock: 'share',
  } as const
  const result = runInProjectScope(
    l.kysely,
    request,
    async (tx) => {
      count.ran += 1
      await work(tx)
    },
    { ...wait, onBusy: () => (count.refused += 1) },
  ).then((done) => (done === null ? 'no access' : 'written'))
  running = [...running, result]
  const refusedTimes = (n: number): Promise<number> =>
    eventually(`refused ${String(n)} times`, () => (count.refused < n ? null : count.refused))
  return { result, count, refusedTimes }
}

/** Takes the turn of these projects alone, as a change does, until `holder` rolls back. */
async function takeTurns(...projectIds: readonly string[]): Promise<void> {
  await holder.query('begin')
  for (const id of projectIds) {
    await holder.query('select pg_advisory_xact_lock(app_project_lock_key($1))', [id])
  }
}

describe('four people who never stop writing', () => {
  const CHANGES = Object.entries(LOCK_PATHS).filter(([, path]) => path.turn === 'exclusive')
  let scene: LockScene
  let people: readonly Firm[]

  beforeAll(async () => {
    scene = await lockScene(app, owner)
    const { at, party } = scene
    people = []
    for (let i = 0; i < 4; i += 1) {
      // Not the role that one of the paths takes away.
      const boss = await memberOf(app, owner, at, { roles: ['client_qc'], partyId: party })
      people = [...people, { ...at, boss }]
    }
  })

  /**
   * Writes on four lanes that are never all closed: each ends only when another one has begun after
   * it. Whoever needs a gap between them waits for ever.
   */
  function relay(): {
    readonly started: number[]
    readonly letGo: () => void
    readonly stop: () => Promise<unknown>
  } {
    const started: number[] = []
    let letGo = false
    let on = true
    const one = async (person: Firm, i: number): Promise<void> => {
      while (on) {
        const { result } = write(lane(i), person, LONG, async () => {
          const mine = started.push(i)
          while (started.length === mine && !letGo) {
            await new Promise((resolve) => setTimeout(resolve, 2))
          }
        })
        expect(await result).toBe('written')
      }
    }
    const all = Promise.all(people.map(one))
    running = [...running, all]
    return {
      started,
      letGo: () => (letGo = true),
      stop: () => {
        on = false
        letGo = true
        return all
      },
    }
  }

  it.each(CHANGES)('%s: no write that comes after it goes before it', async (_name, path) => {
    const { projectId } = scene.at
    const { started, letGo, stop } = relay()
    try {
      await eventually('writes that follow one another', () => (started.length < 12 ? null : true))
      let mark = -1
      let after: readonly number[] = []
      const change = walk(lane(4), path, scene, {
        beforeAct: () => Promise.resolve(),
        beforeEnd: () => {
          after = started.slice(mark)
          return Promise.resolve()
        },
      })
      running = [...running, change]
      const { holding } = await untilQueue(owner, projectId, ({ waiting }) =>
        waiting.has(lane(4).pid),
      )
      mark = started.length
      // Until now nobody left without another one coming; from here on nobody new comes in.
      letGo()
      expect(await change).toBe(path.outcome)
      expect(mark).toBeGreaterThan(0)
      // Whoever began their work later had the turn already when the change began to wait.
      expect(new Set(after).size).toBe(after.length)
      for (const i of after) expect(holding.has(lane(i).pid)).toBe(true)
    } finally {
      await stop()
    }
  })
})

describe('changes that never stop', () => {
  it('three of them, one always waiting behind the other: a write gets in all the same', async () => {
    const s = await lockScene(app, owner)
    const { boss, projectId } = s.at
    const ask = async ({ client }: (typeof changers)[number]): Promise<string> => {
      await client.query('begin')
      return partyUpdate(client, boss.token, projectId, {
        id: s.party,
        name: `Taraf ${randomUUID()}`,
        kind: 'client',
      })
    }
    let line: readonly { who: (typeof changers)[number]; change: Promise<string> }[] = []
    for (const who of changers) {
      const first = line.length === 0
      line = [...line, { who, change: ask(who) }]
      await untilQueue(owner, projectId, (q) => (first ? q.holding : q.waiting).has(who.pid))
    }
    const w = write(lane(0), s.at, { limitMs: 20_000, queueAfterMs: 50 })
    const isIn = (): boolean => w.count.ran > 0
    let handed = 0
    let queuedAt = -1
    // The next one always waits before the turn is given up: asking alone would never be a yes.
    while (!isIn()) {
      const [first, ...rest] = line
      if (first === undefined || handed > 5000) throw new Error('the write never got in')
      expect(await first.change).toBe('updated')
      if (queuedAt < 0) {
        const { waiting } = await queueOf(owner, projectId)
        if (waiting.has(lane(0).pid)) queuedAt = handed
      }
      await first.who.client.query('commit')
      handed += 1
      line = [...rest, { who: first.who, change: ask(first.who) }]
      await untilQueue(owner, projectId, (q) => isIn() || q.waiting.has(first.who.pid))
    }
    expect(await w.result).toBe('written')
    // First it only asked, and was refused each time. Then it stood in the line: at most the three
    // changes that were there before it came first.
    expect(w.count.refused).toBeGreaterThan(0)
    expect(queuedAt).toBeGreaterThanOrEqual(0)
    expect(handed - queuedAt).toBeLessThanOrEqual(4)
    for (const { who, change } of line) {
      expect(await change).toBe('updated')
      await who.client.query('commit')
    }
  })

  it('one write of a project and two in all wait in the database, the others in memory', async () => {
    expect(QUEUE_PLACES).toBe(2)
    const [a, b, c] = [await newFirm(app), await newFirm(app), await newFirm(app)]
    await takeTurns(a.projectId, b.projectId, c.projectId)
    const waiting = async (at: Firm): Promise<readonly number[]> => [
      ...(await queueOf(owner, at.projectId)).waiting,
    ]
    const first = write(lane(0), a, QUEUEING)
    await untilQueue(owner, a.projectId, (q) => q.waiting.has(lane(0).pid))
    const second = write(lane(1), a, QUEUEING)
    await second.refusedTimes(3)
    const other = write(lane(2), b, QUEUEING)
    await untilQueue(owner, b.projectId, (q) => q.waiting.has(lane(2).pid))
    const last = write(lane(3), c, QUEUEING)
    await last.refusedTimes(3)
    expect([await waiting(a), await waiting(b), await waiting(c)]).toEqual([
      [lane(0).pid],
      [lane(2).pid],
      [],
    ])
    await holder.query('rollback')
    const all = await Promise.all([first, second, other, last].map((w) => w.result))
    expect(all).toEqual(['written', 'written', 'written', 'written'])
  })

  it('the place in the database is free again as soon as the turn and the rows are there', async () => {
    const at = await newFirm(app)
    await takeTurns(at.projectId)
    const working = newGate()
    const locking = newGate()
    const first = write(lane(0), at, QUEUEING, async (tx) => {
      await locking.opened
      rowLocksOf(tx).taken()
      await working.opened
    })
    await untilQueue(owner, at.projectId, (q) => q.waiting.has(lane(0).pid))
    await holder.query('rollback')
    await untilQueue(owner, at.projectId, (q) => q.holding.has(lane(0).pid))
    // A change waits for the first write; the next write takes the place behind it.
    await holder.query('begin')
    const change = holder.query('select pg_advisory_xact_lock(app_project_lock_key($1))', [
      at.projectId,
    ])
    await untilQueue(owner, at.projectId, (q) => q.waiting.size === 1)
    const next = write(lane(1), at, QUEUEING)
    // Until the first has its rows it keeps the place.
    await next.refusedTimes(3)
    expect((await queueOf(owner, at.projectId)).waiting.has(lane(1).pid)).toBe(false)
    locking.open()
    await untilQueue(owner, at.projectId, (q) => q.waiting.has(lane(1).pid))
    working.open()
    expect(await first.result).toBe('written')
    await change
    // The first write is over and does not take the place of the next one with it.
    const third = write(lane(2), at, QUEUEING)
    await third.refusedTimes(3)
    expect([...(await queueOf(owner, at.projectId)).waiting]).toEqual([lane(1).pid])
    await holder.query('rollback')
    expect(await next.result).toBe('written')
    expect(await third.result).toBe('written')
  })

  it('and free when the turn never came: the next write of the project takes it', async () => {
    const at = await newFirm(app)
    await takeTurns(at.projectId)
    // As often as there are places in all: one that is lost each time would leave none.
    for (let i = 0; i < QUEUE_PLACES; i += 1) {
      const late = write(lane(0), at, { limitMs: 50, queueAfterMs: 0 })
      await expect(late.result).rejects.toBeInstanceOf(ProjectBusyError)
    }
    const next = write(lane(1), at, QUEUEING)
    await untilQueue(owner, at.projectId, (q) => q.waiting.has(lane(1).pid))
    await holder.query('rollback')
    expect(await next.result).toBe('written')
  })
})

describe('a write that begins again', () => {
  const begun = async (at: Firm, reason: RestartReason, times: number): Promise<unknown> => {
    const told: string[] = []
    let ran = 0
    const wait = { limitMs: 60_000, onRestart: (r: RestartReason) => told.push(r) }
    const w = write(lane(0), at, wait, () => {
      ran += 1
      return ran <= times ? Promise.reject(new RestartScope(reason)) : Promise.resolve()
    })
    const result = await w.result.catch((error: unknown) => (error as Error).name)
    return { result, ran, told: told.length }
  }

  it.each(['locked', 'same_request', 'grown'] as const)(
    '%s: as often as the time allows',
    async (reason) => {
      const at = await newFirm(app)
      expect(await begun(at, reason, 5)).toEqual({ result: 'written', ran: 6, told: 5 })
    },
  )

  it.each(['raced', 'deadlock'] as const)('%s: three runs in all', async (reason) => {
    const at = await newFirm(app)
    expect(await begun(at, reason, 2)).toEqual({ result: 'written', ran: 3, told: 2 })
    expect(await begun(at, reason, 3)).toEqual({ result: 'ProjectBusyError', ran: 3, told: 3 })
  })

  it('has an end, and any other error is not repeated', async () => {
    const at = await newFirm(app)
    const late = write(lane(0), at, { limitMs: 100 }, () =>
      Promise.reject(new RestartScope('locked')),
    )
    await expect(late.result).rejects.toBeInstanceOf(ProjectBusyError)
    const broken = write(lane(0), at, LONG, () => Promise.reject(new Error('broken')))
    await expect(broken.result).rejects.toThrow('broken')
    expect(broken.count.ran).toBe(1)
  })

  it('asks for its rows once, and with a place in the database it may wait for them', async () => {
    const at = await newFirm(app)
    const left: (number | null)[] = []
    const note = (tx: ScopedDb): Promise<void> => {
      left.push(rowLocksOf(tx).leftMs())
      return Promise.resolve()
    }
    await write(lane(0), at, ASKING, note).result
    await write(lane(0), at, QUEUEING, note).result
    expect(left[0]).toBeNull()
    expect(left[1]).toBeGreaterThan(50_000)
  })
})

describe('a write that waits', () => {
  it('for five seconds in all, and in the database from half a second on', () => {
    expect(PROJECT_WAIT).toEqual({ limitMs: 5000, queueAfterMs: 500 })
  })

  it('asks again after a pause that grows, not without end', async () => {
    const at = await newFirm(app)
    await takeTurns(at.projectId)
    const w = write(lane(0), at, { limitMs: 1000, queueAfterMs: 60_000 })
    await expect(w.result).rejects.toBeInstanceOf(ProjectBusyError)
    // With the shortest pauses there are: 20, 40, 80, then 160 ms. A slow machine asks less often.
    expect(w.count.refused).toBeLessThanOrEqual(12)
  })

  it('has no connection while it is in memory, and does its work once', async () => {
    const at = await newFirm(app)
    await takeTurns(at.projectId)
    const w = write(lane(0), at, ASKING)
    await w.refusedTimes(3)
    // The lane has one connection: this would wait for the write if it kept it.
    const free = await sql<{ n: number }>`select 1 as n`.execute(lane(0).kysely)
    expect(free.rows).toEqual([{ n: 1 }])
    expect(w.count.ran).toBe(0)
    await holder.query('rollback')
    expect(await w.result).toBe('written')
    expect(w.count.ran).toBe(1)
  })

  it.each([
    ['in memory', { limitMs: 200, queueAfterMs: 60_000 }],
    ['in the database', { limitMs: 200, queueAfterMs: 0 }],
  ])('%s: has an end, and then nothing ran; the next one works', async (_where, wait) => {
    const at = await newFirm(app)
    await takeTurns(at.projectId)
    const w = write(lane(0), at, wait)
    await expect(w.result).rejects.toBeInstanceOf(ProjectBusyError)
    expect(w.count.ran).toBe(0)
    expect(w.count.refused).toBeGreaterThan(0)
    await holder.query('rollback')
    expect(await write(lane(0), at, LONG).result).toBe('written')
    expect(await turnsOf(owner, lane(0).pid, [at.projectId])).toEqual({})
  })

  it('in the database: goes on when the statement was cut off before its time was over', async () => {
    const at = await newFirm(app)
    await takeTurns(at.projectId)
    await lane(0).client.query(`set statement_timeout = '100ms'`)
    try {
      const w = write(lane(0), at, QUEUEING)
      await w.refusedTimes(2)
      await holder.query('rollback')
      expect(await w.result).toBe('written')
      expect(w.count.ran).toBe(1)
    } finally {
      await lane(0).client.query('reset statement_timeout')
    }
  })

  it('leaves its own time limit behind: the work has that of the connection', async () => {
    const at = await newFirm(app)
    const pool = new pg.Pool({ ...db.appConfig, max: 1, lock_timeout: 4321 })
    try {
      let limit: string | undefined
      const w = write({ kysely: createKysely(pool) }, at, QUEUEING, async (tx) => {
        const r = await sql<{ is: string }>`select current_setting('lock_timeout') as is`.execute(
          tx,
        )
        limit = r.rows[0]?.is
      })
      expect(await w.result).toBe('written')
      expect(limit).toBe('4321ms')
    } finally {
      await pool.end()
    }
  })

  it('an error of its work is no refusal, whatever its code: it comes back and nothing is repeated', async () => {
    const at = await newFirm(app)
    const w = write(lane(0), at, QUEUEING, () =>
      Promise.reject(Object.assign(new Error('of the work'), { code: '55P03' })),
    )
    await expect(w.result).rejects.toThrow('of the work')
    expect(w.count).toEqual({ ran: 1, refused: 0 })
  })

  it('somebody who may not enter is told so at the first try', async () => {
    const at = await newFirm(app)
    const stranger = await newUserWithSession(app)
    await takeTurns(at.projectId)
    const w = write(lane(0), { ...at, boss: stranger }, ASKING)
    expect(await w.result).toBe('no access')
    expect(w.count).toEqual({ ran: 0, refused: 0 })
  })
})

describe('the key', () => {
  it('is worked out with the rights of whoever asks, and from nothing but the id', async () => {
    const r = await owner.query(
      `select prosecdef as definer, provolatile as volatility, proisstrict as strict
         from pg_proc where oid = 'app_project_lock_key(uuid)'::regprocedure`,
    )
    expect(r.rows).toEqual([{ definer: false, volatility: 'i', strict: true }])
  })

  it('is another one for every project, always the same, and no key without a project', async () => {
    const id = '0b0f8a52-6f0c-4b7e-9d53-2f3d1f0c9a11'
    const r = await app.query<{ one: string; again: string; other: string; none: null }>(
      `select app_project_lock_key($1)::text as one, app_project_lock_key($1)::text as again,
              app_project_lock_key($2)::text as other, app_project_lock_key(null) as none`,
      [id, randomUUID()],
    )
    const row = r.rows[0]
    expect(row?.again).toBe(row?.one)
    expect(row?.other).not.toBe(row?.one)
    expect(row?.none).toBeNull()
  })

  /** Four projects in the order of their keys, which is the opposite of the order of their ids. */
  async function crossed(): Promise<readonly string[]> {
    const r = await owner.query<{ id: string }>(
      `select distinct on (by_key) id
         from (select id, ntile(4) over (order by id) as by_id,
                      ntile(4) over (order by app_project_lock_key(id)) as by_key
                 from unnest($1::uuid[]) as t(id)) as q
        where by_id + by_key = 5
        order by by_key`,
      [Array.from({ length: 400 }, () => randomUUID())],
    )
    return r.rows.map((row) => row.id)
  }

  it('a person taken out of four projects: their turns in the order of the keys, not of the ids', async () => {
    const firm = await newFirm(app)
    const ids = await crossed()
    expect(ids).toHaveLength(4)
    expect(ids.toSorted()).toEqual(ids.toReversed())
    for (const id of ids) await newProject(app, firm.boss, firm.accountId, { id })
    const { person } = await memberOfAll(firm, ids)
    const [changer] = changers
    if (changer === undefined) throw new Error('no connection')
    for (const [i, stop] of ids.entries()) {
      await takeTurns(stop)
      await changer.client.query('begin')
      const removal = personRemove(changer.client, firm.boss.token, firm.accountId, person)
      await untilQueue(owner, stop, (q) => q.waiting.has(changer.pid))
      // It has those before the one it waits for and none after it.
      expect(Object.keys(await turnsOf(owner, changer.pid, ids)).toSorted()).toEqual(
        ids.slice(0, i).toSorted(),
      )
      await holder.query('rollback')
      expect(await removal).toMatchObject({ outcome: 'removed', projects: 4 })
      await changer.client.query('rollback')
    }
  })

  async function memberOfAll(
    firm: Firm,
    projectIds: readonly string[],
  ): Promise<{ readonly person: string }> {
    const { id } = await newUserWithSession(app)
    for (const projectId of projectIds) {
      await owner.query(
        `insert into project_member (account_id, project_id, user_id, role_keys, created_by)
         values ($1, $2, $3, '{}', $4)`,
        [firm.accountId, projectId, id, firm.boss.id],
      )
    }
    return { person: id }
  }
})
