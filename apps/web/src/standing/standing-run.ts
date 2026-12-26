import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type {
  AppliedFills,
  FillsCount,
  RecordsClient,
  RevertedOperation,
} from '../api/records-client.ts'
import type { RulesNews } from '../grid/write/rules-step.ts'
import { untilSeen } from '../modules/patience.ts'
import { BEFORE_IT_LOOKS, NO_ANSWER } from '../modules/sure-request.ts'
import { createHold } from '../ui/hold.ts'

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
   * Of the rules of the table: how many records have a value of each. Null, or a rule that is not named: it is not
   * known, and nobody is to be told of none (decision 0023, NK-3 §2). Only a count that began after the last rule was
   * written, the last time they were put to the records and the last undoing says it; somebody else may have added the
   * rule since, or put it to them.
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
  /**
   * Who is told what becomes of the rules each time they are put to the records; one, also when the page has gone. With
   * Ctrl+Z it is undone as well (decision 0029).
   */
  readonly follow: (tell: (news: RulesNews) => void) => void
  /**
   * Undoes what was told of with this id, as the button does; also when the button has gone since a rule was written.
   * False: something else goes on, or nobody knows the end of it, and nothing is asked.
   */
  readonly undoOf: (id: string) => boolean
  /**
   * This person puts the rules to the records no more, and has no strip, until `enter`: nobody is sent to its buttons.
   * What it did can still be undone with Ctrl+Z; whether that may be is for the server to say.
   */
  readonly withdraw: () => void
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
const CLOSED = BEFORE_IT_LOOKS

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
  let isWithdrawn = false

  let isDue = false
  let dueAt = 0
  let how: Stir = 'quiet'
  let timer: ReturnType<typeof setTimeout> | undefined
  /**
   * Another number: records may have been written since, or are being written. While they are no count begins; one that
   * was put off by the server and asked again meanwhile is of the number before.
   */
  let writes = 0
  let tell: (news: RulesNews) => void = () => undefined
  /** By the request the rules were put to the records with: the operation that did it. */
  let done: ReadonlyMap<string, string> = new Map()
  const idOf = (job: Job): string =>
    job.what === 'apply'
      ? job.requestId
      : ([...done].find(([, operation]) => operation === job.operationId)?.[0] ?? '')

  /** The count that is going on. */
  let counting: { readonly gone: AbortController; isAsked: boolean } | null = null

  const holding = createHold(() => {
    change({ isHeld: false })
  })

  const change = (next: Partial<RunSeen>): void => {
    const before = offersOf(seen).join()
    seen = { ...seen, ...next }
    if (offersOf(seen).join() !== before) hold()
    for (const listener of [...listeners]) listener()
  }
  function hold(): void {
    seen = { ...seen, isHeld: true }
    holding.begin()
  }
  /** Whoever goes on pressing while it is held means the button of before: it is held for longer. */
  const isTaken = (press: Press): boolean => offersOf(seen).includes(press) && holding.take()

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
    tell({ id: idOf(job), is: job.what === 'apply' ? 'applying' : 'undoing' })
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
    const id = idOf(job)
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
        if (operationId !== null) done = new Map([...done, [id, operationId]])
        tell(
          operationId === null
            ? { id, is: 'not_applied' }
            : { id, is: 'applied', operation: operationId },
        )
      } else {
        const skipped = new Set(data.skipped.map(({ id }) => id)).size
        const told: Told = { is: 'undone', reverted: data.reverted, skipped }
        need(0, { work: null, applied: others(job), told })
        tell({ id, is: 'undone', reverted: data.reverted, skipped })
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
      if (code === 'already_reverted') {
        need(0, { work: null, applied: others(job), told: { is: 'undone_before' } })
        tell({ id, is: 'undone_before' })
      } else if (CLOSED.has(code) || code === 'not_revertible') {
        need(0, { work: null, applied: others(job), told: { is: 'undo_refused' } })
        tell({ id, is: 'undo_refused' })
      } else stay(job, code, isLost)
      return
    }
    if (code === 'rules_changed') need(0, { work: null, told: { is: 'rules_changed' } })
    else if (code === 'too_many_records') change({ work: null, counted: { is: 'too_many' } })
    else if (CLOSED.has(code)) change({ work: null, counted: NONE, told: { is: 'refused' } })
    else {
      stay(job, code, isLost)
      return
    }
    tell({ id, is: 'not_applied' })
  }
  /** That of another time stays: it can still be undone. */
  const others = (job: Job): Applied | null =>
    job.what === 'undo' && seen.applied?.operationId !== job.operationId ? seen.applied : null
  function stay(job: Job, code: ErrorCode, isLost: boolean): void {
    if (code === 'person_changed') page?.onOtherPerson()
    const why = isLost ? 'unknown' : code === 'service_busy' ? 'busy' : 'refused'
    const canRetry = !isWithdrawn
    change({ work: null, stuck: canRetry ? { job, why } : null })
    const id = idOf(job)
    if (job.what === 'undo')
      tell(isLost ? { id, is: 'undo_unsure', canRetry } : { id, is: 'not_undone' })
    else tell(isLost ? { id, is: 'unsure', canRetry } : { id, is: 'not_applied' })
  }
  /** The button goes that would have found out what became of it. */
  function leaveStuck({ job, why }: Stuck): void {
    if (why !== 'unknown') return
    const id = idOf(job)
    tell(job.what === 'undo' ? { id, is: 'not_undone' } : { id, is: 'unsure', canRetry: false })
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
      isWithdrawn = false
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
      const { stuck } = seen
      need(WAIT_MS[how], { stuck: null, told: null, applied: null })
      if (stuck !== null) leaveStuck(stuck)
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
    follow: (next) => {
      tell = next
    },
    undoOf: (id) => {
      const { stuck, work: now } = seen
      const operationId = done.get(id)
      if (isStopped || now !== null || stuck?.why === 'unknown' || operationId === undefined)
        return false
      const isAgain = stuck?.job.what === 'undo' && stuck.job.operationId === operationId
      void work(isAgain ? stuck.job : { what: 'undo', requestId: newId(), operationId })
      return true
    },
    withdraw: () => {
      const { stuck } = seen
      isWithdrawn = true
      if (stuck === null) return
      change({ stuck: null })
      leaveStuck(stuck)
    },
    stop: () => {
      isStopped = true
      page = null
      clearTimeout(timer)
      holding.stop()
      leaveCount()
    },
  }
}

function pauseOf(usual: number, retryAfterSeconds: number | null): number {
  return Math.max(usual, (retryAfterSeconds ?? 0) * 1_000) + Math.random() * SPREAD_MS
}

const isUnknown = <T>(result: ApiResult<T>): boolean =>
  !result.ok && NO_ANSWER.has(result.error.code)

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
