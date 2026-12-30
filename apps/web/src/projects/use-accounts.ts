import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApiError } from '../api/contract.ts'
import type { AccountList, ProjectsClient } from '../api/projects-client.ts'
import { useTabReturn } from '../ui/use-tab-return.ts'

// The signed-in person's company accounts and projects, held while they are signed in. Pages ask
// with ensure(); the list is fetched once and again only after invalidate() (a create) or a
// retry. A list that has been read is read again without a sign when the person comes back to the tab
// (decision 0017, section 6): they may have been let into a project meanwhile. No global state library: App owns one of these and passes it down.

export type AccountsState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | ({ readonly kind: 'ready' } & AccountList)
  | { readonly kind: 'error'; readonly error: ApiError }

export interface AccountsStore {
  readonly state: AccountsState
  /** Loads the list unless it is loaded or loading. */
  readonly ensure: () => void
  /** Loads the list again (retry after an error). */
  readonly reload: () => void
  /**
   * Reads the list again after something was changed on the page, which keeps showing what it has
   * meanwhile. If it cannot be read, the page says so: what it shows is known to be out of date.
   */
  readonly refresh: () => Promise<void>
  /** Reads the list again without a sign; a failure leaves it as it is. */
  readonly renew: () => void
  /** Forgets the list; the next ensure() loads it again. */
  readonly invalidate: () => void
}

const IDLE: AccountsState = { kind: 'idle' }

export function useAccounts(client: ProjectsClient): AccountsStore {
  const [state, setState] = useState<AccountsState>(IDLE)
  // Also kept in a ref, so two ensure() calls in one render start one request.
  const now = useRef<AccountsState>(IDLE)
  // Each request has a number; only the latest one may write its answer.
  const latest = useRef(0)
  /** The number of the last renewal that has no answer yet. */
  const renewing = useRef(0)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const update = useCallback((next: AccountsState) => {
    now.current = next
    setState(next)
  }, [])

  const reload = useCallback(() => {
    latest.current += 1
    const request = latest.current
    update({ kind: 'loading' })
    void client.list().then((result) => {
      if (!mounted.current || request !== latest.current) return
      update(result.ok ? { kind: 'ready', ...result.data } : { kind: 'error', error: result.error })
    })
  }, [client, update])

  const ensure = useCallback(() => {
    if (now.current.kind === 'idle') reload()
  }, [reload])

  const refresh = useCallback(async (): Promise<void> => {
    latest.current += 1
    const request = latest.current
    const result = await client.list()
    if (!mounted.current || request !== latest.current) return
    update(result.ok ? { kind: 'ready', ...result.data } : { kind: 'error', error: result.error })
  }, [client, update])

  const invalidate = useCallback(() => {
    latest.current += 1
    update(IDLE)
  }, [update])

  const renew = useCallback(() => {
    if (now.current.kind !== 'ready' || renewing.current === latest.current) return
    latest.current += 1
    const request = latest.current
    renewing.current = request
    void client.list().then((result) => {
      if (renewing.current === request) renewing.current = 0
      if (!mounted.current || request !== latest.current || !result.ok) return
      const next: AccountsState = { kind: 'ready', ...result.data }
      // Mostly nothing has changed, and thousands of rows need not be drawn again.
      if (JSON.stringify(next) !== JSON.stringify(now.current)) update(next)
    })
  }, [client, update])
  useTabReturn(renew)

  return { state, ensure, reload, refresh, renew, invalidate }
}
