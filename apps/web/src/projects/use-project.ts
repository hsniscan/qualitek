import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApiError, ApiResult } from '../api/contract.ts'
import type { ProjectsClient, ProjectView } from '../api/projects-client.ts'

export type LoadedProject =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly view: ProjectView }
  | { readonly kind: 'error'; readonly error: ApiError }

/**
 * Reads the project again while the page keeps showing what it has. `keep` says what a failed
 * read does: true leaves the page as it is, false replaces it with the error (what is on screen
 * is known to be out of date). A project that is gone always leaves the screen.
 * Gives the fresh view, or null when it could not be read.
 */
export type RefreshProject = (options: { readonly keep: boolean }) => Promise<ProjectView | null>

export interface ProjectStore {
  readonly loaded: LoadedProject
  readonly refresh: RefreshProject
  /** Starts over with the loading state (the retry button). */
  readonly retry: () => void
}

const LOADING: LoadedProject = { kind: 'loading' }

export function useProject(client: ProjectsClient, projectId: string): ProjectStore {
  const [loaded, setLoaded] = useState<LoadedProject>(LOADING)
  // Each request has a number; only the latest one may write its answer.
  const latest = useRef(0)

  const read = useCallback((): Promise<ApiResult<ProjectView> | null> => {
    latest.current += 1
    const request = latest.current
    return client.get(projectId).then((result) => (request === latest.current ? result : null))
  }, [client, projectId])

  const accept = useCallback((result: ApiResult<ProjectView>, keep: boolean): void => {
    if (result.ok) setLoaded({ kind: 'ready', view: result.data })
    else if (!keep || result.error.code === 'not_found') {
      setLoaded({ kind: 'error', error: result.error })
    }
  }, [])

  const load = useCallback((): void => {
    void read().then((result) => {
      if (result !== null) accept(result, false)
    })
  }, [read, accept])

  useEffect(() => {
    load()
    const requests = latest
    return () => {
      requests.current += 1
    }
  }, [load])

  const refresh = useCallback<RefreshProject>(
    async ({ keep }) => {
      const result = await read()
      if (result === null) return null
      accept(result, keep)
      return result.ok ? result.data : null
    },
    [read, accept],
  )

  const retry = useCallback(() => {
    setLoaded(LOADING)
    load()
  }, [load])

  return { loaded, refresh, retry }
}
