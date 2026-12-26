import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type {
  AppliedFills,
  FillsCount,
  RecordsClient,
  RevertedOperation,
} from '../api/records-client.ts'
import { untilSeen } from '../modules/patience.ts'

// The rules of one table and the records that stand (decision 0030, section 5): how many would change, putting the
// rules to them, and undoing that. It knows no React. It outlives the page: a large project takes half a minute, and
// whoever goes to another page meanwhile finds it going on, or what became of it, when they come back.

export interface OfType {
  readonly type: string
  readonly changes: number
  readonly kept: number
}
export type Counted =
  | { readonly is: 'counting' }
  /** Nothing would change; also where the server says nothing of it any more. */
  | { readonly is: 'none' }
  | { readonly is: 'will'; readonly types: readonly OfType[]; readonly seen: string }
  | { readonly is: 'too_many' }
  | { readonly is: 'failed' }

type Job =
  | { readonly what: 'apply'; readonly requestId: string; readonly seen: string }
  | { readonly what: 'undo'; readonly requestId: string; readonly operationId: string }

export interface Work {
  readonly what: Job['what']
  /** It takes longer than somebody waits without a word. */
  readonly isLong: boolean
  /** Why it is being sent again; null: the first answer is still to come. */
  readonly again: 'busy' | 'silent' | null
}
export interface Stuck {
  readonly job: Job
  /** `unknown`: no answer came, and it may have been done; otherwise nothing was written. */
  readonly why: 'busy' | 'unknown' | 'refused'
}
export interface Applied {
  readonly operationId: string
  readonly changed: number
}
/** What became of the last press where `applied` does not say it; said before all else. */
export type Told =
  | { readonly is: 'rules_changed' }
  /** The person may not any more, or the project cannot be written: nothing was. */
  | { readonly is: 'refused' }
  /** Every record was as the rules say already. */
  | { readonly is: 'nothing_left' }
  | { readonly is: 'undone'; readonly reverted: number; readonly skipped: number }
  | { readonly is: 'undone_before' }
  | { readonly is: 'undo_refused' }

export interface RunSeen {
  readonly counted: Counted
  readonly work: Work | null
  readonly stuck: Stuck | null
  /** What can be undone; until a rule is written, it is undone, or the rules are put to the records again. */
  readonly applied: Applied | null
  readonly told: Told | null
  /**
   * Of the rules of the table: how many records have a value of each; one that is not named has given none. Null: it
   * is not known, and then nobody is to be told of none (decision 0023, NK-3 §2): only a count that began after the last
   * rule was written, the last time they were put to the records and the last undoing says it.
   */
  readonly used: ReadonlyMap<string, number> | null
  /** A button has only just come: no press is taken yet. */
  readonly isHeld: boolean
}
export type Press = 'undo' | 'apply' | 'retry'

/** The buttons that are there, in the order of what is said. While something is written there is none. */
export function offersOf({ counted, work, stuck, applied }: RunSeen): readonly Press[] {
  if (work !== null) return []
  if (stuck !== null) return ['retry']
  const offers: Press[] = []
  if (applied !== null) offers.push('undo')
  if (counted.is === 'will') offers.push('apply')
  if (counted.is === 'failed') offers.push('retry')
  return offers
}

/** What the person does: a count waits until they have written the last of several rules. */
export type Stir = 'quiet' | 'cells' | 'window'

export interface StandingRun {
  readonly subscribe: (listener: () => void) => () => void
  readonly seen: () => RunSeen
  /** The page of the table is there; returns what is called when it goes. */
  readonly enter: (onOtherPerson: () => void) => () => void
  /** A rule was written: the number is not right any more. */
  readonly touch: () => void
  readonly stir: (how: Stir) => void
  readonly apply: () => void
  readonly undo: () => void
  /** What did not come through, once more: the same request, so that it is done once; or the count. */
  readonly retry: () => void
  readonly stop: () => void
}

export type StandingClient = Pick<RecordsClient, 'countFills' | 'applyFills' | 'revertOperation'>
export interface StandingRunOptions {
  readonly client: StandingClient
  readonly person: string
  readonly project: string
  readonly table: string
  /** Records may have been written. */
  readonly onWritten: () => void
}

/** Going through the tabs of a module counts nothing. */
export const OPEN_MS = 200
/** After the last thing the person did; in an open cell they are longer at it than between two. */
export const WAIT_MS: Readonly<Record<Stir, number>> = {
  quiet: 1_500,
  cells: 15_000,
  window: Number.POSITIVE_INFINITY,
}
/** The server counts one at a time, for everybody: further and further apart. */
export const COUNT_PAUSES_MS = [2_000, 4_000, 8_000, 15_000, 30_000] as const
const WORK_PAUSES_MS = [1_000, 2_000, 3_000, 5_000] as const
/** Two tabs that were refused together must not come back together. */
const SPREAD_MS = 500
/** So long it is sent again by itself: longer than any of them takes. */
export const PATIENCE_MS = 90_000
const LEAST_TRIES = 3
/**
 * A press that was meant for the button of before must not be taken by the one that comes in its place: so long nobody
 * may have pressed anything.
 */
export const HOLD_MS = 800
export const LONG_WORK_MS = 2_000
/** Shown for less it was seen by nobody. */
const SEEN_MS = 500

const COUNTING: Counted = { is: 'counting' }
const NONE: Counted = { is: 'none' }
const FRESH: RunSeen = {
  ...{ counted: COUNTING, work: null, stuck: null, applied: null, told: null, isHeld: false },
  used: null,
}
/** The person may not any more, or the project cannot be written: nothing is counted for them. */
const CLOSED: ReadonlySet<ErrorCode> = new Set([
  ...(['forbidden', 'not_found', 'project_archived', 'setup_pending'] as const),
])

/** No answer, or none that says what became of it: it may have been done. */
const UNKNOWN: ReadonlySet<ErrorCode> = new Set([
  ...(['network_error', 'unknown_error', 'internal_error'] as const),
])

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
const newId = (): string => crypto.randomUUID()

export function createStandingRun(options: StandingRunOptions): StandingRun {
  const { client, person, project, table, onWritten } = options
  let seen = FRESH
  const listeners = new Set<() => void>()
  let page: { readonly onOtherPerson: () => void; readonly since: number } | null = null
  /** Something ended while nobody looked. */
  let isUnseen = false
  let isStopped = false

  let isDue = false
  let dueAt = 0
  let how: Stir = 'quiet'
  let timer: ReturnType<typeof setTimeout> | undefined
  /**
   * Another number: records may have been written since, or are being written. While they are no count begins; one that
   * was put off by the server and asked again meanwhile is of the number before.
   */
  let writes = 0
  /** The count that is going on. */
  let counting: { readonly gone: AbortController; isAsked: boolean } | null = null

  let holding: ReturnType<typeof setTimeout> | undefined

  const change = (next: Partial<RunSeen>): void => {
    const before = offersOf(seen).join()
    seen = { ...seen, ...next }
    if (offersOf(seen).join() !== before) hold()
    for (const listener of [...listeners]) listener()
  }
  function hold(): void {
    clearTimeout(holding)
    seen = { ...seen, isHeld: true }
    holding = setTimeout(() => {
      change({ isHeld: false })
    }, HOLD_MS)
  }
  /** Whoever goes on pressing while it is held means the button of before: it is held for longer. */
  function isTaken(press: Press): boolean {
    if (!offersOf(seen).includes(press)) return false
    if (seen.isHeld) hold()
    return !seen.isHeld
  }

  // ---- Counting ----

  function plan(): void {
    clearTimeout(timer)
    if (!isDue || page === null || seen.work !== null || counting !== null) return
    const left = dueAt - Date.now()
    if (left === Number.POSITIVE_INFINITY) return
    timer = setTimeout(
      () => {
        isDue = false
        void count()
      },
      Math.max(0, left),
    )
  }
  function leaveCount(): void {
    counting?.gone.abort()
    counting = null
  }
  function need(ms: number, more: Partial<RunSeen> = {}): void {
    isDue = true
    dueAt = Date.now() + ms
    // One that is on its way is waited for: the server would only have two. Its answer is not taken.
    if (counting?.isAsked === false) leaveCount()
    change({ ...more, counted: COUNTING, used: null })
    plan()
  }

  async function count(): Promise<void> {
    const mine = { gone: new AbortController(), isAsked: false, writes }
    counting = mine
    const answer = await answerOf(mine)
    if (counting !== mine) return
    counting = null
    if (answer !== null)
      change({ counted: countedOf(answer), used: mine.writes === writes ? usedOf(answer) : null })
    plan()
  }
  /** Null: nobody waits for it any more. */
  async function answerOf(mine: {
    readonly gone: AbortController
    isAsked: boolean
  }): Promise<ApiResult<FillsCount> | null> {
    const { signal } = mine.gone
    const isWanted = (): boolean => counting === mine && !isDue
    for (let tries = 0; ; tries += 1) {
      await untilSeen()
      if (!isWanted()) return null
      mine.isAsked = true
      const result = await client.countFills(project, table, signal)
      mine.isAsked = false
      if (!isWanted()) return null
      const pause = COUNT_PAUSES_MS[tries]
      if (result.ok || result.error.code !== 'service_busy' || pause === undefined) return result
      await sleep(pauseOf(pause, result.error.retryAfterSeconds))
    }
  }

  // ---- Writing ----

  const send = (job: Job): Promise<ApiResult<AppliedFills | RevertedOperation>> => {
    const { requestId } = job
    return job.what === 'apply'
      ? client.applyFills(project, table, { requestId, person, seen: job.seen })
      : client.revertOperation(project, job.operationId, { requestId, person })
  }

  /** `isUnsure`: no answer came to it before. */
  async function work(job: Job, isUnsure = false): Promise<void> {
    const since = Date.now()
    const now: Work = { what: job.what, isLong: false, again: null }
    writes += 1
    change({ work: now, stuck: null, told: null, used: null })
    clearTimeout(timer)
    const long = setTimeout(() => {
      if (seen.work !== null) change({ work: { ...seen.work, isLong: true } })
    }, LONG_WORK_MS)
    let result = await send(job)
    let isLost = isUnsure || isUnknown(result)
    for (let tries = 1; !isStopped && isPassing(result); tries += 1) {
      if (tries >= LEAST_TRIES && Date.now() - since >= PATIENCE_MS) break
      const again = result.error.code === 'service_busy' ? 'busy' : 'silent'
      change({ work: { ...(seen.work ?? now), again } })
      const pause = WORK_PAUSES_MS[Math.min(tries, WORK_PAUSES_MS.length) - 1] ?? 0
      await sleep(pauseOf(pause, result.error.retryAfterSeconds))
      if (stopped()) break
      result = await send(job)
      isLost ||= isUnknown(result)
    }
    clearTimeout(long)
    if (stopped()) return
    if (page === null) isUnseen = true
    settle(job, result, isLost)
    // Also where no answer came: they may have been.
    if (result.ok || isLost) onWritten()
    plan()
  }
  const stopped = (): boolean => isStopped

  function settle(
    job: Job,
    result: ApiResult<AppliedFills | RevertedOperation>,
    isLost: boolean,
  ): void {
    if (result.ok) {
      const { data } = result
      if ('types' in data) {
        const { operationId } = data
        const changed = data.types.reduce((sum, one) => sum + one.changed, 0)
        change({
          work: null,
          ...(operationId === null
            ? { told: { is: 'nothing_left' } }
            : { applied: { operationId, changed } }),
          // With a rule that was written meanwhile it is counted again.
          ...(isDue ? {} : { counted: NONE }),
        })
      } else {
        const skipped = new Set(data.skipped.map(({ id }) => id)).size
        const told: Told = { is: 'undone', reverted: data.reverted, skipped }
        need(0, { work: null, applied: null, told })
      }
      return
    }
    const { code } = result.error
    // The rights are asked for first: such an answer does not say what became of the request before.
    if (isLost && CLOSED.has(code)) {
      stay(job, code, isLost)
      return
    }
    if (job.what === 'undo') {
      if (code === 'already_reverted')
        need(0, { work: null, applied: null, told: { is: 'undone_before' } })
      else if (CLOSED.has(code) || code === 'not_revertible')
        need(0, { work: null, applied: null, told: { is: 'undo_refused' } })
      else stay(job, code, isLost)
      return
    }
    if (code === 'rules_changed') need(0, { work: null, told: { is: 'rules_changed' } })
    else if (code === 'too_many_records') change({ work: null, counted: { is: 'too_many' } })
    else if (CLOSED.has(code)) change({ work: null, counted: NONE, told: { is: 'refused' } })
    else stay(job, code, isLost)
  }
  function stay(job: Job, code: ErrorCode, isLost: boolean): void {
    if (code === 'person_changed') page?.onOtherPerson()
    const why = isLost ? 'unknown' : code === 'service_busy' ? 'busy' : 'refused'
    change({ work: null, stuck: { job, why } })
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    seen: () => seen,
    enter: (onOtherPerson) => {
      const mine = { onOtherPerson, since: Date.now() }
      page = mine
      how = 'quiet'
      // What nobody knows the end of stays as well: the same request finds it out.
      const isKept = seen.work !== null || isUnseen || seen.stuck?.why === 'unknown'
      if (isKept) plan()
      else need(OPEN_MS, { stuck: null, told: null })
      return () => {
        if (page !== mine) return
        page = null
        clearTimeout(timer)
        // A count that is given up here is still owed: whoever comes back may find nothing else asking for it.
        if (counting !== null) isDue = true
        leaveCount()
        if (Date.now() - mine.since >= SEEN_MS) isUnseen = false
      }
    },
    touch: () => {
      need(WAIT_MS[how], { stuck: null, told: null, applied: null })
    },
    stir: (next) => {
      how = next
      if (!isDue) return
      dueAt = Date.now() + WAIT_MS[how]
      plan()
    },
    apply: () => {
      const { counted } = seen
      if (!isTaken('apply') || counted.is !== 'will') return
      void work({ what: 'apply', requestId: newId(), seen: counted.seen })
    },
    undo: () => {
      const { applied } = seen
      if (!isTaken('undo') || applied === null) return
      void work({ what: 'undo', requestId: newId(), operationId: applied.operationId })
    },
    retry: () => {
      const { stuck } = seen
      if (!isTaken('retry')) return
      if (stuck === null) need(0)
      else void work(stuck.job, stuck.why === 'unknown')
    },
    stop: () => {
      isStopped = true
      page = null
      clearTimeout(timer)
      clearTimeout(holding)
      leaveCount()
    },
  }
}

function pauseOf(usual: number, retryAfterSeconds: number | null): number {
  return Math.max(usual, (retryAfterSeconds ?? 0) * 1_000) + Math.random() * SPREAD_MS
}

const isUnknown = <T>(result: ApiResult<T>): boolean => !result.ok && UNKNOWN.has(result.error.code)

/** It may come through when it is sent again. */
const isPassing = <T>(
  result: ApiResult<T>,
): result is Extract<ApiResult<T>, { readonly ok: false }> =>
  !result.ok && (result.error.code === 'service_busy' || result.error.code === 'network_error')

function usedOf(answer: ApiResult<FillsCount>): RunSeen['used'] {
  if (!answer.ok || 'tooMany' in answer.data) return null
  const used = new Map<string, number>()
  for (const { id, records } of answer.data.types.flatMap((one) => one.used))
    used.set(id, (used.get(id) ?? 0) + records)
  return used
}

function countedOf(answer: ApiResult<FillsCount>): Counted {
  if (!answer.ok) return CLOSED.has(answer.error.code) ? NONE : { is: 'failed' }
  const { data } = answer
  if ('tooMany' in data) return { is: 'too_many' }
  const types = data.types.filter(({ changes }) => changes > 0)
  if (types.length === 0) return NONE
  return { is: 'will', types: data.types, seen: data.seen }
}
