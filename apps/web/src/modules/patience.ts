import type { ApiResult } from '../api/contract.ts'

// How a table asks (decision 0021, section 3): not while nobody looks at the tab, and again after a
// little while when the server says that this person has as many questions running as they may.

/** After the first answer of "busy"; then it is said, and trying again is up to the person. */
const RETRIES = 3
const USUAL_WAIT_MS = 1_000
/** Two tabs that were refused together must not come back together. */
const SPREAD_MS = 500

/** The tab is looked at. */
export function untilSeen(): Promise<void> {
  if (document.visibilityState !== 'hidden') return Promise.resolve()
  return new Promise((resolve) => {
    const onChange = (): void => {
      if (document.visibilityState === 'hidden') return
      document.removeEventListener('visibilitychange', onChange)
      resolve()
    }
    document.addEventListener('visibilitychange', onChange)
  })
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Null, also from `ask`: nobody waits for the answer any more, and nothing further is asked. */
export async function askPatiently<T>(
  ask: () => Promise<ApiResult<T> | null>,
  isOpen: () => boolean,
): Promise<ApiResult<T> | null> {
  for (let left = RETRIES; ; left -= 1) {
    await untilSeen()
    if (!isOpen()) return null
    const result = await ask()
    if (result === null || !isOpen()) return null
    if (result.ok || result.error.code !== 'service_busy' || left === 0) return result
    const { retryAfterSeconds } = result.error
    const least = retryAfterSeconds === null ? USUAL_WAIT_MS : retryAfterSeconds * 1_000
    await wait(least + Math.random() * SPREAD_MS)
  }
}
