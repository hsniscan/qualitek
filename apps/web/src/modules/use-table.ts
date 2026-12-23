import { useCallback, useEffect, useState } from 'react'
import type { ApiError } from '../api/contract.ts'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView, ViewsClient } from '../api/views-client.ts'
import type { RowSource } from '../grid/types.ts'
import { markTableLoaded } from '../perf.ts'
import { askPatiently } from './patience.ts'
import { tableSource } from './table-source.ts'

export type LoadedTable =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly view: TableView; readonly source: RowSource }
  | { readonly kind: 'error'; readonly error: ApiError }

export interface TableStore {
  readonly loaded: LoadedTable
  /** Starts over with the loading state. */
  readonly retry: () => void
}

export interface TableClients {
  readonly views: ViewsClient
  readonly records: RecordsClient
}

/** One reading of the definition. Another one is another object. */
interface Turn {
  /** Read because an answer said that the one before was out of date. */
  readonly isAgain: boolean
}

const LOADING: LoadedTable = { kind: 'loading' }
const DISAGREES: LoadedTable = {
  kind: 'error',
  error: { code: 'unknown_error', fields: [], retryAfterSeconds: null },
}

/**
 * A table of the project: its definition as this person has it, and where its rows come from. When an
 * answer shows that their rights or the definition have changed, all of it leaves the screen at once
 * and is read anew: rows that were read with wider rights must not stay (decision 0021, section 3).
 */
export function useTable(
  { views, records }: TableClients,
  projectId: string,
  viewId: string,
): TableStore {
  const [loaded, setLoaded] = useState<LoadedTable>(LOADING)
  const [turn, setTurn] = useState<Turn>({ isAgain: false })

  useEffect(() => {
    let isOver = false
    let hasRows = false
    const isOpen = (): boolean => !isOver
    const onOutdated = (): void => {
      isOver = true
      // Out of date again before a single row fitted: asking once more would go on for ever.
      if (turn.isAgain && !hasRows) {
        setLoaded(DISAGREES)
        return
      }
      setLoaded(LOADING)
      setTurn({ isAgain: true })
    }
    const onRows = (): void => {
      if (!hasRows) markTableLoaded()
      hasRows = true
    }
    const read = async (): Promise<void> => {
      const result = await askPatiently(() => views.view(projectId, viewId), isOpen)
      if (result === null) return
      if (!result.ok) {
        setLoaded({ kind: 'error', error: result.error })
        return
      }
      const view = result.data
      const source = tableSource({ records, projectId, view, isOpen, onRows, onOutdated })
      setLoaded({ kind: 'ready', view, source })
    }
    void read()
    return () => {
      isOver = true
    }
  }, [views, records, projectId, viewId, turn])

  const retry = useCallback((): void => {
    setLoaded(LOADING)
    setTurn({ isAgain: false })
  }, [])

  return { loaded, retry }
}
