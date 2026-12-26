import type { ApiError, ApiResult, ErrorCode } from '../api/contract.ts'
import { askPatiently } from './patience.ts'

// A request that writes and that a window sends itself, not the queue of the table (decision 0023, NK-3 §2): what came
// of it is said in that window. It is sent again under the same id, so that it is done once; and never is it said to be
// done, or not to be, when nobody knows.

/** No answer, or none that says what became of it: it may have been done. */
export const NO_ANSWER: ReadonlySet<ErrorCode> = new Set([
  ...(['network_error', 'unknown_error', 'internal_error'] as const),
])
/**
 * Said before the server looks whether it has done the request already: after an answer that was lost such a one does not
 * say what became of it.
 */
export const BEFORE_IT_LOOKS: ReadonlySet<ErrorCode> = new Set([
  ...(['forbidden', 'not_found', 'project_archived', 'setup_pending'] as const),
])
const TOO_BUSY: ReadonlySet<ErrorCode> = new Set([...(['service_busy', 'rate_limited'] as const)])

export type Outcome<T> =
  | { readonly is: 'done'; readonly data: T }
  /** Nothing was done, and this is why. */
  | { readonly is: 'refused'; readonly error: ApiError }
  | { readonly is: 'unknown' }
  /** The session is over, or it is somebody else's by now. */
  | {
      readonly is: 'session'
      readonly whose: 'other' | 'nobody'
      /** An answer before this one was lost. */
      readonly mayBeDone: boolean
    }

/** Once more by itself where no answer came; one that is busy is asked as often as a table is (patience.ts). */
const AGAIN = 1
const PAUSE_MS = 1_000

/** They have waited for two answers already: so long for a third. */
const LOOK_MS = 5_000

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** `send`: the same request each time. `wasLost`: it was sent before, and no answer came. */
export async function askSurely<T>(
  send: () => Promise<ApiResult<T>>,
  wasLost = false,
): Promise<Outcome<T>> {
  let isLost = wasLost
  for (let left = AGAIN; ; left -= 1) {
    const result = await askPatiently(send, () => true)
    if (result?.ok === true) return { is: 'done', data: result.data }
    const code = result?.error.code ?? 'network_error'
    if (code === 'person_changed') return { is: 'session', whose: 'other', mayBeDone: isLost }
    if (code === 'not_authenticated') return { is: 'session', whose: 'nobody', mayBeDone: isLost }
    if (result !== null && !NO_ANSWER.has(code)) {
      const isUntold = isLost && (BEFORE_IT_LOOKS.has(code) || TOO_BUSY.has(code))
      return isUntold ? { is: 'unknown' } : { is: 'refused', error: result.error }
    }
    if (left === 0) return { is: 'unknown' }
    isLost = true
    await sleep(PAUSE_MS)
  }
}

/** After no answer the record itself is looked at, which says more; null: that has none in time either. */
export const lookAfter = <T>(read: () => Promise<ApiResult<T>>): Promise<ApiResult<T> | null> =>
  Promise.race([askPatiently(read, () => true), sleep(LOOK_MS).then(() => null)])
