import { useCallback, useEffect, useState } from 'react'
import type { ApiError } from '../api/contract.ts'
import type { CatalogPackage, InstallClient } from '../api/install-client.ts'

export type CatalogState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly packages: readonly CatalogPackage[] }
  | { readonly kind: 'error'; readonly error: ApiError }

export interface Catalog {
  readonly state: CatalogState
  /** What can be chosen: empty until loaded, and when nothing is on offer. */
  readonly offered: readonly CatalogPackage[]
  readonly retry: () => void
}

const LOADING: CatalogState = { kind: 'loading' }
const NONE: readonly CatalogPackage[] = []

/** The ready-made packages on offer; asked for only while `needed` (nothing to choose, no call). */
export function useCatalog(client: InstallClient, needed: boolean): Catalog {
  const [state, setState] = useState<CatalogState>(LOADING)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!needed) return
    let active = true
    void client.packages().then((result) => {
      if (!active) return
      setState(
        result.ok
          ? { kind: 'ready', packages: result.data }
          : { kind: 'error', error: result.error },
      )
    })
    return () => {
      active = false
    }
  }, [client, needed, attempt])

  const retry = useCallback(() => {
    setState(LOADING)
    setAttempt((count) => count + 1)
  }, [])

  return { state, offered: state.kind === 'ready' ? state.packages : NONE, retry }
}
