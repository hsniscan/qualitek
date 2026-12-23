import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApiError, ApiResult, ErrorCode } from '../api/contract.ts'

export type Loaded<T> =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly data: T }
  | { readonly kind: 'error'; readonly error: ApiError }

/**
 * Reads again while the page keeps showing what it has. `keep` says what a failed read does: true
 * leaves the page as it is, false replaces it with the error (what is on screen is known to be out
 * of date). A page the person may no longer see always leaves the screen.
 */
export type Refresh<T> = (options: { readonly keep: boolean }) => Promise<ApiResult<T> | null>

export interface LoadedStore<T> {
  readonly loaded: Loaded<T>
  /** Null when a later read has taken over. */
  readonly refresh: Refresh<T>
  /** What was read last, for an answer that arrives before the page is drawn again. */
  readonly newest: () => T | null
  /** Starts over with the loading state (the retry button). */
  readonly retry: () => void
}

/** Nothing here for this person (any more): missing, or not theirs to see. */
const CLOSED: ReadonlySet<ErrorCode> = new Set(['not_found', 'forbidden'])
export const isClosed = (code: ErrorCode): boolean => CLOSED.has(code)

const LOADING = { kind: 'loading' } as const

/**
 * What a page of its own data shows, as useProject does for the project. `onRefresh` goes with every
 * refresh, that is after everything done on the page, for what is held elsewhere. Both must keep
 * their identity.
 */
export function useLoaded<T>(
  load: () => Promise<ApiResult<T>>,
  onRefresh?: () => void,
): LoadedStore<T> {
  const [loaded, setLoaded] = useState<Loaded<T>>(LOADING)
  // Each request has a number; only the latest one may write its answer.
  const latest = useRef(0)
  const lastRead = useRef<T | null>(null)

  const read = useCallback((): Promise<ApiResult<T> | null> => {
    latest.current += 1
    const request = latest.current
    return load().then((result) => (request === latest.current ? result : null))
  }, [load])

  const accept = useCallback((result: ApiResult<T>, keep: boolean): void => {
    if (result.ok) {
      lastRead.current = result.data
      setLoaded({ kind: 'ready', data: result.data })
    } else if (!keep || isClosed(result.error.code)) {
      setLoaded({ kind: 'error', error: result.error })
    }
  }, [])

  const start = useCallback((): void => {
    void read().then((result) => {
      if (result !== null) accept(result, false)
    })
  }, [read, accept])

  useEffect(() => {
    start()
    const requests = latest
    return () => {
      requests.current += 1
    }
  }, [start])

  const refresh = useCallback<Refresh<T>>(
    async ({ keep }) => {
      onRefresh?.()
      const result = await read()
      if (result !== null) accept(result, keep)
      return result
    },
    [read, accept, onRefresh],
  )

  const retry = useCallback(() => {
    setLoaded(LOADING)
    start()
  }, [start])

  const newest = useCallback((): T | null => lastRead.current, [])

  return { loaded, refresh, newest, retry }
}
