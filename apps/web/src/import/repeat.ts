import type { ApiResult, ErrorCode } from '../api/contract.ts'

// Sending a request until it has an answer (decision 0034, its contract, section 5).

/** Waits before each further attempt; after the last one the upload is left half done. */
export const WAITS_MS = [500, 1000, 2000, 5000] as const

/** The network, no answer, 429 and 503: nobody knows whether the request arrived, or it may come again. */
const AGAIN: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'network_error',
  'service_busy',
  'rate_limited',
])
export const comesAgain = (code: ErrorCode): boolean => AGAIN.has(code)

/** Ends early, without an error, when the signal is aborted. */
export type Wait = (ms: number, signal?: AbortSignal) => Promise<void>
export const wait: Wait = (ms, signal) =>
  new Promise((resolve) => {
    if (signal?.aborted === true) {
      resolve()
      return
    }
    const end = (): void => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', end)
      resolve()
    }
    const timer = setTimeout(end, ms)
    signal?.addEventListener('abort', end)
  })

const isEnded = (signal: AbortSignal | undefined): boolean => signal?.aborted === true

/** `send` sends the very same request each time. */
export async function repeated<T>(
  send: () => Promise<ApiResult<T>>,
  waitFor: Wait,
  signal?: AbortSignal,
): Promise<ApiResult<T>> {
  let result = await send()
  for (const ms of WAITS_MS) {
    if (result.ok || !comesAgain(result.error.code) || isEnded(signal)) return result
    // The server may ask for more time than that.
    await waitFor(Math.max(ms, (result.error.retryAfterSeconds ?? 0) * 1000), signal)
    if (isEnded(signal)) return result
    result = await send()
  }
  return result
}
