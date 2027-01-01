import { useCallback, useEffect, useState } from 'react'
import type { ApiError } from '../api/contract.ts'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView, ViewsClient } from '../api/views-client.ts'
import { markTableLoaded } from '../perf.ts'
import type { RowWrites } from '../grid/types.ts'
import type { WriteDesk } from '../session/write-desk.ts'
import type { LeftKeeper } from '../texts/left-keeper.ts'
import { askPatiently } from './patience.ts'
import type { Lane } from './request-lane.ts'
import { tableReader, type TableReader } from './table-source.ts'

export type LoadedTable =
  /** `isOfOther`: the server has answered somebody else, and who is here is being asked. */
  | { readonly kind: 'loading'; readonly isOfOther?: true }
  | { readonly kind: 'ready'; readonly view: TableView; readonly reader: TableReader }
  | { readonly kind: 'error'; readonly error: ApiError }

export interface TableStore {
  readonly loaded: LoadedTable
  /** Starts over with the loading state. */
  readonly retry: () => void
}

export interface TableClients {
  readonly views: ViewsClient
  readonly records: RecordsClient
  readonly desk: WriteDesk
}

export interface TableOwner {
  /** Who is signed in on this page. */
  readonly person: string
  /** The rights are others now: what else is on the page was read with those of before, the menu too. */
  readonly onRights: () => void
  /** The answers are for somebody else: another tab has signed in. Asks who it is now. */
  readonly onOtherPerson: () => Promise<void>
}

/** One reading of the definition. Another one is another object. */
interface Turn {
  /** So many times in a row an answer said that the one before was out of date, and no row came. */
  readonly again: number
}
/** Several changes may follow each other; what never agrees is not asked for without end. */
const MOST_AGAIN = 3

const LOADING: LoadedTable = { kind: 'loading' }
const OF_OTHER: LoadedTable = { kind: 'loading', isOfOther: true }
const DISAGREES: LoadedTable = {
  kind: 'error',
  error: { code: 'unknown_error', fields: [], retryAfterSeconds: null },
}

/**
 * A table of the project: its definition as this person has it, and where its rows come from. When an
 * answer shows that their rights or the definition have changed, all of it leaves the screen at once
 * and is read anew: rows that were read with wider rights must not stay (decision 0021, section 3).
 * One that is another person's is never shown: the name and the menu on the page are not theirs.
 */
export function useTable(
  { views, records }: Omit<TableClients, 'desk'>,
  { person, onRights, onOtherPerson }: TableOwner,
  projectId: string,
  viewId: string,
  /** Told of the rows; it must keep its identity. */
  writes: RowWrites,
  /** The place of all questions but lists; it too. */
  others: Lane,
  /** And this. */
  left: LeftKeeper,
): TableStore {
  const [loaded, setLoaded] = useState<LoadedTable>(LOADING)
  const [turn, setTurn] = useState<Turn>({ again: 0 })

  useEffect(() => {
    let isOver = false
    let hasRows = false
    const isOpen = (): boolean => !isOver
    const onOutdated = (): void => {
      isOver = true
      onRights()
      const again = hasRows ? 0 : turn.again
      if (again === MOST_AGAIN) {
        setLoaded(DISAGREES)
        return
      }
      setLoaded(LOADING)
      setTurn({ again: again + 1 })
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
      if (view.person !== person) {
        setLoaded(OF_OTHER)
        await onOtherPerson()
        // Still here: nobody could say who it is, or it is this person again.
        if (isOpen()) setLoaded(DISAGREES)
        return
      }
      const reader = tableReader({
        records,
        projectId,
        view,
        isOpen,
        onRows,
        onOutdated,
        writes,
        others,
        left,
      })
      setLoaded({ kind: 'ready', view, reader })
    }
    void read()
    return () => {
      isOver = true
    }
  }, [
    views,
    records,
    projectId,
    viewId,
    turn,
    person,
    onRights,
    onOtherPerson,
    writes,
    others,
    left,
  ])

  const retry = useCallback((): void => {
    setLoaded(LOADING)
    setTurn({ again: 0 })
  }, [])

  return { loaded, retry }
}
