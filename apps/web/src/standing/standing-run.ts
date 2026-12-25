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
  /** Null: there was nothing left to change. */
  readonly operationId: string | null
  readonly changed: number
}
/** What became of the last press, said beside the number that follows it. */
export type Told =
  | { readonly is: 'rules_changed' }
  | { readonly is: 'undone'; readonly reverted: number; readonly skipped: number }
  | { readonly is: 'undone_before' }
  | { readonly is: 'undo_refused' }

export interface RunSeen {
  readonly counted: Counted
  readonly work: Work | null
  readonly stuck: Stuck | null
  /** Said again whenever nothing else would change: it can still be undone. */
  readonly applied: Applied | null
  readonly told: Told | null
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
/** The second press of a double click must not fall on the button that comes in the place of the first. */
export const LEAST_WORK_MS = 800
export const LONG_WORK_MS = 2_000
/** Shown for less it was seen by nobody. */
const SEEN_MS = 500

const COUNTING: Counted = { is: 'counting' }
const NONE: Counted = { is: 'none' }
const FRESH: RunSeen = { counted: COUNTING, work: null, stuck: null, applied: null, told: null }
/** The person may not any more, or the project cannot be written: nothing is said of it. */
const CLOSED: ReadonlySet<ErrorCode> = new Set([
  ...(['forbidden', 'not_found', 'project_archived', 'setup_pending'] as const),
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
  /** The count that is going on. */
  let counting: { readonly gone: AbortController; isAsked: boolean } | null = null

  const change = (next: Partial<RunSeen>): void => {
    seen = { ...seen, ...next }
    for (const listener of [...listeners]) listener()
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
    change({ ...more, counted: COUNTING })
    plan()
  }

  async function count(): Promise<void> {
    const mine = { gone: new AbortController(), isAsked: false }
    counting = mine
    const answer = await answerOf(mine)
    if (counting !== mine) return
    counting = null
    if (answer !== null) change({ counted: countedOf(answer) })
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
    change({ work: now, stuck: null, told: null })
    clearTimeout(timer)
    const long = setTimeout(() => {
      if (seen.work !== null) change({ work: { ...seen.work, isLong: true } })
    }, LONG_WORK_MS)
    let isLost = isUnsure
    let result = await send(job)
    for (let tries = 1; !isStopped && isPassing(result); tries += 1) {
      isLost ||= result.error.code === 'network_error'
      if (tries >= LEAST_TRIES && Date.now() - since >= PATIENCE_MS) break
      const again = result.error.code === 'service_busy' ? 'busy' : 'silent'
      change({ work: { ...(seen.work ?? now), again } })
      const pause = WORK_PAUSES_MS[Math.min(tries, WORK_PAUSES_MS.length) - 1] ?? 0
      await sleep(pauseOf(pause, result.error.retryAfterSeconds))
      if (!stopped()) result = await send(job)
    }
    const left = since + LEAST_WORK_MS - Date.now()
    if (left > 0) await sleep(left)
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
        const changed = data.types.reduce((sum, one) => sum + one.changed, 0)
        const applied = { operationId: data.operationId, changed }
        // With a rule that was written meanwhile it is counted again.
        change({ work: null, applied, ...(isDue ? {} : { counted: NONE }) })
      } else {
        const skipped = new Set(data.skipped.map(({ id }) => id)).size
        const told: Told = { is: 'undone', reverted: data.reverted, skipped }
        need(0, { work: null, applied: null, told })
      }
      return
    }
    const { code } = result.error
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
    else if (CLOSED.has(code)) change({ work: null, counted: NONE })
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
      if (seen.work === null && !isUnseen) need(OPEN_MS, FRESH)
      else plan()
      return () => {
        if (page !== mine) return
        page = null
        clearTimeout(timer)
        leaveCount()
        if (Date.now() - mine.since >= SEEN_MS) isUnseen = false
      }
    },
    touch: () => {
      need(WAIT_MS[how], seen.work === null ? { stuck: null, told: null } : {})
    },
    stir: (next) => {
      how = next
      if (!isDue) return
      dueAt = Date.now() + WAIT_MS[how]
      plan()
    },
    apply: () => {
      const { counted, stuck } = seen
      if (seen.work !== null || stuck !== null || counted.is !== 'will') return
      void work({ what: 'apply', requestId: newId(), seen: counted.seen })
    },
    undo: () => {
      const { counted, stuck, applied } = seen
      if (seen.work !== null || stuck !== null || counted.is !== 'none') return
      if (applied === null || applied.operationId === null) return
      void work({ what: 'undo', requestId: newId(), operationId: applied.operationId })
    },
    retry: () => {
      if (seen.work !== null) return
      if (seen.stuck !== null) void work(seen.stuck.job, seen.stuck.why === 'unknown')
      else if (seen.counted.is === 'failed') need(0)
    },
    stop: () => {
      isStopped = true
      page = null
      clearTimeout(timer)
      leaveCount()
    },
  }
}

function pauseOf(usual: number, retryAfterSeconds: number | null): number {
  return Math.max(usual, (retryAfterSeconds ?? 0) * 1_000) + Math.random() * SPREAD_MS
}

/** It may come through when it is sent again. */
const isPassing = <T>(
  result: ApiResult<T>,
): result is Extract<ApiResult<T>, { readonly ok: false }> =>
  !result.ok && (result.error.code === 'service_busy' || result.error.code === 'network_error')

function countedOf(answer: ApiResult<FillsCount>): Counted {
  if (!answer.ok) return CLOSED.has(answer.error.code) ? NONE : { is: 'failed' }
  const { data } = answer
  if ('tooMany' in data) return { is: 'too_many' }
  const types = data.types.filter(({ changes }) => changes > 0)
  if (types.length === 0) return NONE
  return { is: 'will', types: data.types, seen: data.seen }
}
