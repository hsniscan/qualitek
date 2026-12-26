import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import type { AppliedFills, FillsCount, RevertedOperation } from '../api/records-client.ts'
import type { SeenRow } from '../grid/write/writes-seen.ts'
import {
  createServer,
  failure,
  PERSON,
  rig,
  SPOTS,
  storeOn,
  VIEW,
  type TestClock,
} from '../grid/write/test-writes.ts'
import { HOLD_MS } from '../ui/hold.ts'
import { createStandingRun, PATIENCE_MS } from './standing-run.ts'

// Ctrl+Z over a table whose rules are put to the records that stand (decision 0029, "Uygula"dan sonra Ctrl+Z), with the
// real strip and the real queue, a server that is busy, fails and loses its answers, and somebody who types a rule, puts
// them to the records and presses whatever there is, in any order. A list by hand of what they have done says what a
// press may undo: only the last of it, or nothing. Nothing is undone twice, and in the end all of it goes back.

function randomOf(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const CLOCK: TestClock = {
  now: () => Date.now(),
  after: (ms, run) => {
    const timer = setTimeout(run, ms)
    return () => {
      clearTimeout(timer)
    }
  },
  pass: async (ms) => {
    await vi.advanceTimersByTimeAsync(ms)
  },
}

interface Deed {
  readonly what: 'typed' | 'applied'
  /** The operation; of rules that were put to the records null until the server has done it. */
  operation: string | null
  isUndone: boolean
}

async function world(seed: number): Promise<Readonly<Record<string, number>>> {
  const random = randomOf(seed)
  const below = (n: number): number => Math.floor(random() * n)
  const counts: Record<string, number> = {}
  const count = (name: string): void => {
    counts[name] = (counts[name] ?? 0) + 1
  }
  const server = createServer()
  server.records.set('r1', { version: 1, fields: { no: 'N', day: 'D0' } })
  /** The rules as the records have them: the value of the cell when they were put to them last. */
  let given: readonly (string | null)[] = []
  let deeds: readonly Deed[] = []
  /** That the rules are being put to the records with. */
  let asking: Deed | null = null
  let isGood = false
  let serial = 0

  // --- what the server does, and what it says of it
  const answers = new Map<string, ApiResult<never>>()
  const travel = async <T>(requestId: string, work: () => ApiResult<T>): Promise<ApiResult<T>> => {
    await new Promise((resolve) => setTimeout(resolve, 20 + below(1500)))
    const luck = isGood ? 1 : random()
    if (luck < 0.12) return failure('network_error')
    if (luck < 0.24) return failure('service_busy', { retryAfterSeconds: 1 + below(3) })
    if (luck < 0.3) return failure('rate_limited')
    if (luck < 0.35) return failure('unknown_error')
    const known = answers.get(requestId) as ApiResult<T> | undefined
    const result = known ?? work()
    if (result.ok) answers.set(requestId, result as ApiResult<never>)
    if (luck < 0.45) return failure('unknown_error')
    if (luck < 0.55) return failure('network_error')
    return result
  }
  const day = (): string | null => server.records.get('r1')?.fields.day ?? null
  /** What may be undone by what was pressed so far, that has not come yet. */
  let allowed: readonly Deed[] = []
  const undoing = (operation: string): Deed => {
    const deed = deeds.find((one) => one.operation === operation)
    if (deed === undefined) throw new Error(`nobody has done ${operation}`)
    expect(deed.isUndone, 'undone twice').toBe(false)
    expect(allowed, 'undone, and nobody has asked for it').toContain(deed)
    allowed = allowed.filter((one) => one !== deed)
    deed.isUndone = true
    return deed
  }
  const run = createStandingRun({
    ...{ person: PERSON, project: 'p', table: 'rule', onWritten: () => undefined },
    client: {
      countFills: () =>
        Promise.resolve<ApiResult<FillsCount>>({
          ok: true,
          data: { types: [{ type: 'lift', changes: 3, kept: 0, used: [] }], seen: String(day()) },
        }),
      applyFills: (_project, _table, { requestId, seen }) =>
        travel<AppliedFills>(requestId, () => {
          if (seen !== String(day())) return failure('rules_changed')
          if (asking === null) throw new Error('not pressed')
          asking.operation = requestId
          given = [...given, day()]
          return { ok: true, data: { operationId: requestId, types: [{ type: 'l', changed: 3 }] } }
        }),
      revertOperation: (_project, operation, { requestId }) =>
        travel<RevertedOperation>(requestId, () => {
          if (deeds.some((one) => one.operation === operation && one.isUndone))
            return failure('already_reverted')
          undoing(operation)
          given = given.slice(0, -1)
          return { ok: true, data: { operationId: requestId, reverted: 3, skipped: [] } }
        }),
    },
  })
  const store = storeOn(
    rig({
      ...{ server, clock: CLOCK },
      client: {
        createRecord: server.create,
        updateRecord: async (...asked) => {
          const before = day()
          const result = await server.update(...asked)
          if (result.ok && day() !== before) typing = asked[3].requestId
          return result
        },
        revertOperation: async (...asked) => {
          const result = await server.revert(...asked)
          if (result.ok) undoing(asked[1])
          return result
        },
      },
    }),
  )
  let typing = ''
  run.follow((news) => {
    store.ruled(VIEW.id, news, () => run.undoOf(news.id))
  })
  // as use-standing.ts has it
  let since = store.turn()
  store.subscribe(() => {
    if (store.changedSince(since).size === 0) return
    since = store.turn()
    run.touch()
  })
  let leave = run.enter(() => undefined)
  await CLOCK.pass(HOLD_MS * 2)

  // --- by hand
  /** Nobody knows of these, or nothing came of them. */
  const isThere = (deed: Deed): boolean => !deed.isUndone
  const last = (): Deed | undefined => deeds.findLast(isThere)
  const isBusy = (): boolean => run.seen().work !== null || run.seen().stuck !== null
  const row = (): SeenRow => {
    const [read] = server.rows()
    if (read === undefined) throw new Error('no row')
    return store.seen().rowOf(read, VIEW.id)
  }
  const type = async (): Promise<void> => {
    serial += 1
    const value = `D${String(serial)}`
    store.write({ view: VIEW, record: 'r1', spot: SPOTS.day, row: row() }, { text: value, value })
    await CLOCK.pass(1)
    expect(day()).toBe(value)
    deeds = [...deeds, { what: 'typed', operation: typing, isUndone: false }]
    count('typed')
  }
  const apply = (): void => {
    if (run.seen().work !== null) return
    run.apply()
    if (run.seen().work === null) return
    asking = { what: 'applied', operation: null, isUndone: false }
    deeds = [...deeds, asking]
    count('applied')
  }
  /** Put to them once more by the same request, that is the last thing they have done. */
  const retry = (): void => {
    const { stuck, work } = run.seen()
    run.retry()
    if (work !== null || run.seen().work?.what !== 'apply') return
    asking = stuck?.why === 'unknown' ? asking : null
    asking ??= { what: 'applied', operation: null, isUndone: false }
    deeds = [...deeds.filter((one) => one !== asking), asking]
    count('tried again')
  }
  /** Something was typed and undone while the strip was at it. */
  let isTypedUndone = false
  /** What the person sees of what they have done last, when they press. */
  const press = async (): Promise<void> => {
    const one = last()
    const { work, stuck } = run.seen()
    const [before, undone] = [day(), given.length]
    if (one !== undefined) allowed = [...allowed.filter((other) => other !== one), one]
    store.undo(VIEW)
    const code = store.seen().undoIn(VIEW.id).notice?.stayed?.code
    if (one?.what === 'typed') isTypedUndone = true
    if (one?.what === 'applied') {
      if (work?.what === 'apply') expect(code).toBe('rules_applying')
      else if (work?.what === 'undo') expect(code).toBe('rules_undoing')
      else if (stuck?.why === 'unknown')
        expect(['rules_unsure', 'rules_undo_unsure']).toContain(code)
      if (code !== undefined) count(code)
    }
    if (work !== null || stuck?.why === 'unknown') {
      // Nothing older is touched, and nothing at all: also not when it is pressed again and again.
      if (one?.what === 'applied') {
        store.undo(VIEW)
        // What was typed and undone since is what they have undone last.
        if (!isTypedUndone) store.redo(VIEW)
        await CLOCK.pass(0)
        expect([day(), given.length]).toEqual([before, undone])
      }
    }
    await CLOCK.pass(1)
  }
  /** What was put to the records and came to nothing is no step: it is taken from the list as soon as that is known. */
  const settle = (): void => {
    if (isBusy()) {
      const { stuck } = run.seen()
      if (stuck === null || stuck.why === 'unknown' || stuck.job.what === 'undo') return
    } else isTypedUndone = false
    deeds = deeds.filter(({ operation }) => operation !== null)
  }

  const step = async (): Promise<void> => {
    settle()
    const luck = random()
    // A rule typed while nobody knows whether they were put to the records: then nobody will. By itself in the tests of
    // the queue; here it would only blur the list.
    const isUnsure = run.seen().stuck?.why === 'unknown'
    const isWorking = run.seen().work !== null
    const isApplying = run.seen().work?.what === 'apply'
    if (luck < 0.2 && !isUnsure && !isApplying) await type()
    else if (luck < 0.4) apply()
    else if (luck < 0.65) await press()
    else if (luck < 0.72) {
      const { applied } = run.seen()
      const deed = deeds.find(({ operation }) => operation === applied?.operationId)
      if (deed !== undefined) allowed = [...allowed, deed]
      run.undo()
      if (run.seen().work?.what === 'undo' && !isWorking) count('undone in the strip')
    } else if (luck < 0.8) {
      retry()
    } else if (luck < 0.85) {
      leave()
      await CLOCK.pass(below(3000))
      leave = run.enter(() => undefined)
    } else await CLOCK.pass(below(luck < 0.95 ? 4000 : PATIENCE_MS * 2))
  }

  for (let i = 0; i < 40; i += 1) await step()

  // --- and all the way back
  isGood = true
  for (let i = 0; i < 12 && run.seen().work !== null; i += 1) await CLOCK.pass(PATIENCE_MS)
  for (let i = 0; i < 4 && run.seen().stuck !== null; i += 1) {
    await CLOCK.pass(HOLD_MS * 2)
    retry()
    await CLOCK.pass(PATIENCE_MS)
  }
  expect(isBusy()).toBe(false)
  settle()
  for (let i = 0; i < 100 && last() !== undefined; i += 1) {
    const [one, before] = [last(), deeds.filter(isThere).length]
    await press()
    await CLOCK.pass(5_000)
    // One press more where the answer to an undoing was lost: it says so.
    const isTold = store.seen().undoIn(VIEW.id).notice?.stayed?.code === 'rules_before'
    if (isTold) count('undone before')
    else expect([one?.isUndone, deeds.filter(isThere).length]).toEqual([true, before - 1])
  }
  expect([day(), given]).toEqual(['D0', []])
  run.stop()
  return counts
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

/** More of them, from another number on: UNDO_RUNS=8000 UNDO_FROM=1000 */
const RUNS = Number(process.env['UNDO_RUNS'] ?? 600)
const FROM = Number(process.env['UNDO_FROM'] ?? 1)

it('undoes only what was done last, once, and in the end all of it', async () => {
  const all: Record<string, number> = {}
  for (let seed = FROM; seed < FROM + RUNS; seed += 1) {
    try {
      for (const [name, n] of Object.entries(await world(seed))) all[name] = (all[name] ?? 0) + n
    } catch (error) {
      throw new Error(`seed ${String(seed)}`, { cause: error })
    }
    vi.clearAllTimers()
  }
  if (RUNS < 600) return
  for (const name of [
    ...['typed', 'applied', 'undone in the strip', 'rules_applying', 'rules_undoing'],
    ...['rules_unsure', 'rules_undo_unsure', 'tried again'],
  ])
    expect(all[name] ?? 0, name).toBeGreaterThan(20)
}, 600_000)
