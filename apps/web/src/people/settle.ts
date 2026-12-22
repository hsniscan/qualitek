import type { ApiResult, ErrorCode } from '../api/contract.ts'
import { isClosed, type Refresh } from './use-loaded.ts'

/** The request was refused before anything was looked at: the page is still right. */
const PAGE_IS_RIGHT: ReadonlySet<ErrorCode> = new Set(['not_authenticated', 'rate_limited'])

/** No readable answer, or one that a request gets when its work has been done before. */
const MAYBE_DONE: ReadonlySet<ErrorCode> = new Set([
  'network_error',
  'unknown_error',
  'person_not_found',
  'already_member',
  'state_changed',
])

/**
 * How an action ended, with the page brought up to date. Some failures may still mean that the
 * work is done: the first answer was lost, or someone else was faster. Then `landed` looks on the
 * page for what the action was to bring about; it gives the result in that case, and null when it
 * is not there.
 */
export async function settle<T, Page>(
  result: ApiResult<T>,
  refresh: Refresh<Page>,
  landed: (page: Page) => T | null,
): Promise<ApiResult<T>> {
  if (result.ok) {
    await refresh({ keep: false })
    return result
  }
  if (PAGE_IS_RIGHT.has(result.error.code)) return result
  // "Look at the list" must not be said about a list that is known to be old.
  const fresh = await refresh({ keep: result.error.code !== 'state_changed' })
  if (fresh === null || !fresh.ok || !MAYBE_DONE.has(result.error.code)) return result
  const data = landed(fresh.data)
  return data === null ? result : { ok: true, data }
}

/**
 * The same for someone who gives up their own place: after that this page is closed to them. "Not
 * found" or "forbidden", to the request or to the reading after it, then says so: `closed` is the
 * result in that case. What it means depends on the action: someone else may have closed the page.
 */
export async function settleOwnExit<T, Page>(
  result: ApiResult<T>,
  refresh: Refresh<Page>,
  closed: T,
): Promise<ApiResult<T>> {
  if (result.ok || PAGE_IS_RIGHT.has(result.error.code)) return result
  if (isClosed(result.error.code)) return { ok: true, data: closed }
  const fresh = await refresh({ keep: true })
  return fresh !== null && !fresh.ok && isClosed(fresh.error.code)
    ? { ok: true, data: closed }
    : result
}
