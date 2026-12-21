// Timings for decision 0009, readable in the browser with
// performance.getEntriesByName('qk:auth') or performance.getEntriesByType('mark').
export const PERF = {
  authSubmit: 'qk:auth:submit',
  authDone: 'qk:auth:done',
  authMeasure: 'qk:auth',
  appReady: 'qk:app:ready',
} as const

function mark(name: string): void {
  if (typeof performance.mark === 'function') performance.mark(name)
}

/** Click on submit. */
export function markAuthSubmit(): void {
  mark(PERF.authSubmit)
}

/** Result on screen (success or error); measures click to result as "qk:auth". */
export function markAuthDone(): void {
  mark(PERF.authDone)
  if (typeof performance.measure === 'function') {
    performance.measure(PERF.authMeasure, PERF.authSubmit, PERF.authDone)
  }
}

/** First meaningful render: the session is known and a real page is on screen. */
export function markAppReady(): void {
  if (performance.getEntriesByName(PERF.appReady).length === 0) mark(PERF.appReady)
}
