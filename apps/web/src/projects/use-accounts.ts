import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApiError } from '../api/contract.ts'
import type { Account, ProjectsClient } from '../api/projects-client.ts'

// The signed-in person's company accounts and projects, held while they are signed in. Pages ask
// with ensure(); the list is fetched once and again only after invalidate() (a create) or a
// retry. No global state library: App owns one of these and passes it down.

export type AccountsState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly accounts: readonly Account[] }
  | { readonly kind: 'error'; readonly error: ApiError }

export interface AccountsStore {
  readonly state: AccountsState
  /** Loads the list unless it is loaded or loading. */
  readonly ensure: () => void
  /** Loads the list again (retry after an error). */
  readonly reload: () => void
  /** Forgets the list; the next ensure() loads it again. */
  readonly invalidate: () => void
}

const IDLE: AccountsState = { kind: 'idle' }

export function useAccounts(client: ProjectsClient): AccountsStore {
  const [state, setState] = useState<AccountsState>(IDLE)
  // The kind is also kept in a ref, so two ensure() calls in one render start one request.
  const kind = useRef<AccountsState['kind']>('idle')
  // Each request has a number; only the latest one may write its answer.
  const latest = useRef(0)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const update = useCallback((next: AccountsState) => {
    kind.current = next.kind
    setState(next)
  }, [])

  const reload = useCallback(() => {
    latest.current += 1
    const request = latest.current
    update({ kind: 'loading' })
    void client.list().then((result) => {
      if (!mounted.current || request !== latest.current) return
      update(
        result.ok
          ? { kind: 'ready', accounts: result.data }
          : { kind: 'error', error: result.error },
      )
    })
  }, [client, update])

  const ensure = useCallback(() => {
    if (kind.current === 'idle') reload()
  }, [reload])

  const invalidate = useCallback(() => {
    latest.current += 1
    update(IDLE)
  }, [update])

  return { state, ensure, reload, invalidate }
}
