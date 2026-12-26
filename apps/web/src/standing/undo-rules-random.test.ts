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
// real strip and the real queue, a server that is busy, slow, fails and loses its answers, and somebody who types a rule,
// puts them to the records and presses whatever there is, in any order, also several times before the first is answered. A
// list by hand of what they have done says what a press may undo: only the last of it, or nothing. Nothing is undone
// twice, and in the end all of it goes back but what nobody could find out any more.

function randomOf(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** So long the undoing of a cell may take. */
const SLOW_MS = 1500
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
  /** That is what the server knows. */
  isUndone: boolean
  /** Told of as undone, or that it cannot be: no press is for it any more. */
  isOver: boolean
  /** Whether the rules were put to the records nobody can find out any more: a press on it is only told. */
  isLost: boolean
}
const deedOf = (what: Deed['what'], operation: string | null = null): Deed => ({
  ...{ what, operation, isUndone: false, isOver: false, isLost: false },
})
const RECORDS = ['r1', 'r2', 'r3'] as const

async function world(seed: number): Promise<Readonly<Record<string, number>>> {
  const random = randomOf(seed)
  // the strip spreads what it sends again: the same world for the same number
  vi.spyOn(Math, 'random').mockImplementation(randomOf(-seed))
  const below = (n: number): number => Math.floor(random() * n)
  const counts: Record<string, number> = {}
  const count = (name: string): void => {
    counts[name] = (counts[name] ?? 0) + 1
  }
  const server = createServer()
  for (const id of RECORDS) server.records.set(id, { version: 1, fields: { no: id, day: 'D0' } })
  /** What the rules did to the records and is not undone, by the operations. */
  let given: readonly string[] = []
  let deeds: readonly Deed[] = []
  /** Of the rules that were put to the records: by the request. */
  const byRequest = new Map<string, Deed>()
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
  const dayOf = (id: string): string | null => server.records.get(id)?.fields.day ?? null
  /** The rules as they stand. */
  const days = (): string => RECORDS.map(dayOf).join()
  /** What may be undone by what was pressed so far, that has not come yet. */
  let allowed: readonly Deed[] = []
  /** What the server saw that nobody has asked for; thrown there it would only be an answer that is lost. */
  let wrong: readonly string[] = []
  const undoing = (operation: string): Deed => {
    const deed = deeds.find((one) => one.operation === operation)
    if (deed === undefined) throw new Error(`nobody has done ${operation}`)
    if (deed.isUndone) wrong = [...wrong, `${operation} undone twice`]
    if (!allowed.includes(deed))
      wrong = [...wrong, `${operation} undone, and nobody has asked for it`]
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
          data: { types: [{ type: 'lift', changes: 3, kept: 0, used: [] }], seen: days() },
        }),
      applyFills: (_project, _table, { requestId, seen }) =>
        travel<AppliedFills>(requestId, () => {
          if (seen !== days()) return failure('rules_changed')
          const deed = byRequest.get(requestId)
          if (deed === undefined) throw new Error('not pressed')
          deed.operation = requestId
          given = [...given, requestId]
          return { ok: true, data: { operationId: requestId, types: [{ type: 'l', changed: 3 }] } }
        }),
      revertOperation: (_project, operation, { requestId }) =>
        travel<RevertedOperation>(requestId, () => {
          if (deeds.some((one) => one.operation === operation && one.isUndone))
            return failure('already_reverted')
          undoing(operation)
          given = given.filter((one) => one !== operation)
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
          const before = days()
          const result = await server.update(...asked)
          if (result.ok && days() !== before) typing = asked[3].requestId
          return result
        },
        revertOperation: async (...asked) => {
          // Some are answered at once; behind the others the next presses wait.
          if (!isGood && random() < 0.5)
            await new Promise((resolve) => setTimeout(resolve, 1 + below(SLOW_MS)))
          const result = await server.revert(...asked)
          if (result.ok) undoing(asked[1]).isOver = true
          return result
        },
      },
    }),
  )
  let typing = ''
  run.follow((news) => {
    const deed = byRequest.get(news.id) ?? deedOf('applied')
    byRequest.set(news.id, deed)
    if (news.is === 'applying') deeds = [...deeds.filter((one) => one !== deed), deed]
    if (['undone', 'undone_before', 'undo_refused'].includes(news.is)) deed.isOver = true
    if (news.is === 'unsure' && !news.canRetry) {
      deed.isLost = true
      count('lost')
    }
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
  const isThere = (deed: Deed): boolean => !deed.isOver
  /** Pressed for, and the server has not answered yet. */
  let waiting: readonly Deed[] = []
  /** The press for it waits behind those: when its turn comes it is told, and whatever was pressed after it falls. */
  let lost: Deed | null = null
  const isQueued = (): boolean => waiting.some(isThere)
  const last = (): Deed | undefined =>
    deeds.findLast((one) => isThere(one) && one !== lost && !waiting.includes(one))
  const isBusy = (): boolean => run.seen().work !== null || run.seen().stuck !== null
  const row = (id: string): SeenRow => {
    const read = server.rows().find((one) => one.id === id)
    if (read === undefined) throw new Error('no row')
    return store.seen().rowOf(read, VIEW.id)
  }
  const type = async (): Promise<void> => {
    if (isQueued()) await CLOCK.pass(SLOW_MS * waiting.length + 1)
    expect(wrong).toEqual([])
    settle()
    serial += 1
    const [value, id] = [`D${String(serial)}`, RECORDS[below(RECORDS.length)] ?? 'r1']
    const { work, stuck } = run.seen()
    store.write({ view: VIEW, record: id, spot: SPOTS.day, row: row(id) }, { text: value, value })
    await CLOCK.pass(1)
    expect(dayOf(id)).toBe(value)
    deeds = [...deeds, deedOf('typed', typing)]
    count('typed')
    if (work !== null || stuck?.why === 'unknown') count(`typed in ${work?.what ?? 'the unknown'}`)
  }
  const apply = (): void => {
    if (run.seen().work !== null) return
    run.apply()
    if (run.seen().work !== null) count('applied')
  }
  /** Put to them once more by the same request, that is the last thing they have done. */
  const retry = (): void => {
    const { work } = run.seen()
    run.retry()
    if (work === null && run.seen().work?.what === 'apply') count('tried again')
  }
  /** Something was typed and undone while the strip was at it. */
  let isTypedUndone = false
  /** What the person sees of what they have done last, when they press. */
  const press = async (): Promise<void> => {
    settle()
    const one = last()
    const { work, stuck } = run.seen()
    const isBehind = isQueued()
    const before = [days(), given.length]
    // Behind one that is only told, with others before it that are not answered: it falls with that.
    const isFalling =
      lost !== null && (one === undefined || deeds.indexOf(one) < deeds.indexOf(lost))
    if (isFalling) count('behind what is lost')
    else if (one?.isLost === true) {
      lost = one
      count(isBehind ? 'lost behind another' : 'lost at once')
    } else if (one !== undefined) {
      allowed = [...allowed.filter((other) => other !== one), one]
      if (one.what === 'typed') waiting = [...waiting, one]
    }
    store.undo(VIEW)
    const code = store.seen().undoIn(VIEW.id).notice?.stayed?.code
    if (one?.what === 'typed') isTypedUndone = true
    if (one?.what === 'applied' && !isFalling) {
      if (one.isLost) {
        if (!isBehind) expect(code).toBe('rules_lost')
      } else if (work?.what === 'apply') expect(code).toBe('rules_applying')
      else if (work?.what === 'undo') expect(code).toBe('rules_undoing')
      else if (stuck?.why === 'unknown')
        expect(['rules_unsure', 'rules_undo_unsure']).toContain(code)
      if (code !== undefined) count(code)
    }
    if (!isBehind && (work !== null || stuck?.why === 'unknown')) {
      // Nothing older is touched, and nothing at all: also not when it is pressed again and again.
      if (one?.what === 'applied' && !one.isLost) {
        store.undo(VIEW)
        // What was typed and undone since is what they have undone last.
        if (!isTypedUndone) store.redo(VIEW)
        await CLOCK.pass(0)
        expect([days(), given.length]).toEqual(before)
      }
    }
    await CLOCK.pass(random() < 0.5 && !isGood ? 0 : 1)
    settle()
  }
  /** What was put to the records and came to nothing is no step: it is taken from the list as soon as that is known. */
  let unknown: readonly string[] = []
  const settle = (): void => {
    if (!isQueued()) {
      if (lost !== null) {
        const { operation } = lost
        deeds = deeds.filter((one) => one !== lost)
        if (operation !== null) unknown = [...unknown, operation]
      }
      waiting = []
      lost = null
    }
    if (isBusy()) {
      const { stuck } = run.seen()
      if (stuck === null || stuck.why === 'unknown' || stuck.job.what === 'undo') return
    } else isTypedUndone = false
    deeds = deeds.filter(({ operation, isLost }) => operation !== null || isLost)
  }

  const step = async (): Promise<void> => {
    settle()
    const luck = random()
    const isWorking = run.seen().work !== null
    if (luck < 0.2) await type()
    else if (luck < 0.4) apply()
    else if (luck < 0.65) for (let i = below(4); i >= 0; i -= 1) await press()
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
      if (random() < 0.4) {
        // Not another page: they may not put them to the records for a while, and the strip is not there.
        run.withdraw()
        count('without the right')
        if (random() < 0.5) await press()
      }
      await CLOCK.pass(below(3000))
      leave = run.enter(() => undefined)
    } else await CLOCK.pass(below(luck < 0.95 ? 4000 : PATIENCE_MS * 2))
  }

  for (let i = 0; i < 40; i += 1) {
    await step()
    expect(wrong).toEqual([])
  }

  // --- and all the way back
  // Each press that waits may take so long, one after the other.
  await CLOCK.pass(SLOW_MS * Math.max(4, waiting.length) + 1)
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
    const before = deeds.filter(isThere).length
    await press()
    await CLOCK.pass(5_000)
    settle()
    // Also where it was undone before and its answer was lost, or is lost: it says so, and nothing older is touched.
    if (store.seen().undoIn(VIEW.id).notice?.stayed?.code === 'rules_before') count('undone before')
    expect(deeds.filter(isThere).length).toBe(before - 1)
  }
  expect(wrong).toEqual([])
  expect([days(), given.toSorted()]).toEqual([RECORDS.map(() => 'D0').join(), unknown.toSorted()])
  run.stop()
  return counts
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.restoreAllMocks()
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
    ...['typed in apply', 'typed in undo', 'typed in the unknown', 'lost', 'lost at once'],
    ...['lost behind another', 'behind what is lost', 'without the right'],
  ])
    expect(all[name] ?? 0, name).toBeGreaterThan(20)
}, 600_000)
