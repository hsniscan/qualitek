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
  /** The same for whoever does not wait for the answer. A failure changes nothing on screen. */
  readonly renew: () => void
  /** Starts over with the loading state (the retry button). */
  readonly retry: () => void
}

const LOADING: LoadedProject = { kind: 'loading' }

/**
 * The one record of the open project: the menu and every page read this one (decision 0017, section
 * 6). It is read again without a sign when the person comes back to the tab, and when a request
 * inside the project is refused; the pages do not repeat their own requests for it.
 */
export function useProject(client: ProjectsClient, projectId: string): ProjectStore {
  const [loaded, setLoaded] = useState<LoadedProject>(LOADING)
  // Requests are numbered: an answer never replaces that of a later request.
  const asked = useRef(0)
  const shown = useRef(0)

  const read = useCallback(
    async (keep: boolean): Promise<ApiResult<ProjectView>> => {
      asked.current += 1
      const request = asked.current
      const result = await client.get(projectId)
      const isKept = !result.ok && keep && result.error.code !== 'not_found'
      if (request > shown.current && !isKept) {
        shown.current = request
        setLoaded(
          result.ok ? { kind: 'ready', view: result.data } : { kind: 'error', error: result.error },
        )
      }
      return result
    },
    [client, projectId],
  )

  const refresh = useCallback<RefreshProject>(
    async ({ keep }) => {
      const result = await read(keep)
      return result.ok ? result.data : null
    },
    [read],
  )

  const renew = useCallback((): void => {
    void read(true)
  }, [read])

  useEffect(() => {
    const newest = shown
    newest.current = asked.current
    void read(false)
    return () => {
      newest.current = Number.POSITIVE_INFINITY
    }
  }, [read])

  useEffect(() => {
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') renew()
    }
    document.addEventListener('visibilitychange', onVisible)
    const stop = client.onRefused(projectId, renew)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      stop()
    }
  }, [client, projectId, renew])

  const retry = useCallback((): void => {
    setLoaded(LOADING)
    void read(false)
  }, [read])

  return { loaded, refresh, renew, retry }
}
