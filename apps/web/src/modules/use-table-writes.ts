import { useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { TableView } from '../api/views-client.ts'
import { isWritten } from '../grid/cell-use.ts'
import type { CellContext } from '../grid/cell-value.ts'
import type { AskCell } from '../grid/write/cell-names.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { WriteKit } from '../grid/write/kit.ts'
import type { WriteDesk } from '../session/write-desk.ts'
import type { RowTap } from './row-tap.ts'
import { canBin } from './use-row-acts.tsx'

export interface TableWritesOptions {
  readonly desk: WriteDesk
  readonly projectId: string
  readonly view: TableView
  readonly context: CellContext
  /** Of the project: which day it is there. */
  readonly timeZone: string
  readonly tap: RowTap
  /** What a cell can be set to; the same for as long as the view is. */
  readonly ask: AskCell
  /** A value is changed in the card beside it: what is said of the queue is said here, also by a table nobody writes in. */
  readonly isCardWritten: boolean
}

export interface TableWrites {
  /** Null: this person writes nothing here, or what it takes is not there yet. */
  readonly writes: CellWrites | null
  /** It is on its way: what is typed meanwhile is kept by the table. */
  readonly isComing: boolean
  readonly kit: WriteKit | null
  readonly hasFailed: boolean
}

/** Those the server says of a project; a table that can be written in again says that it is over. */
const OF_PROJECT: ReadonlySet<string> = new Set([
  'project_archived',
  'setup_pending',
  'type_not_ready',
])

/** Writing in this table (decision 0024): over the one queue of its project, which goes on without it. */
export function useTableWrites(options: TableWritesOptions): TableWrites {
  const { desk, projectId, view, context, timeZone, tap, ask } = options
  const { isCardWritten } = options
  const { kit, stores, hasFailed } = useSyncExternalStore(desk.subscribe, desk.seen)
  // Also by whoever only adds rows to it, or deletes some: the queue is what undoes that.
  const isOpenHere = useMemo(
    () => isCardWritten || isWritten(view.columns) || view.create !== undefined || canBin(view),
    [view, isCardWritten],
  )
  const [writes, setWrites] = useState<CellWrites | null>(null)

  useEffect(() => {
    if (isOpenHere) void desk.open()
  }, [desk, isOpenHere])

  // Before the first cell can be opened, and taken away before the next table opens one.
  useLayoutEffect(() => {
    if (!isOpenHere || kit === null || stores === null) return undefined
    const store = stores.of(projectId)
    const { columns, create } = view
    const made = kit.createCellWrites({
      ...{ store, columns, context, ask, create, parts: kit.parts },
      view: {
        ...{ id: view.id, type: view.recordType, columns: columns.map(({ path }) => path) },
        spots: columns.flatMap((column) => kit.spotOf(column) ?? []),
      },
      today: () => kit.dayIn(timeZone, new Date()),
    })
    if (OF_PROJECT.has(store.seen().halted ?? '')) store.resume()
    tap.attach(made)
    desk.show(projectId)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- made only now: a store sends as soon as it is there
    setWrites(made)
    return () => {
      made.leave()
      tap.attach(null)
      desk.show(null)
      setWrites(null)
    }
  }, [desk, isOpenHere, kit, stores, projectId, view, context, timeZone, tap, ask])

  const isMissing = hasFailed && isOpenHere && kit === null
  const isComing = isOpenHere && writes === null && !isMissing
  return { writes, isComing, kit, hasFailed: isMissing }
}
