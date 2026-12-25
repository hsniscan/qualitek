import { useCallback, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import { labelText } from '../ui/show.ts'
import type { CellContext } from './cell-value.ts'
import type { RowStore } from './row-store.ts'
import type { GridView } from './types.ts'
import type { AddedRow, GridWrites } from './writing.ts'

export interface RowPageOptions {
  readonly writes: GridWrites | undefined
  readonly context: CellContext
  readonly view: GridView
  readonly store: RowStore
  /** What another row begins with, by the filters of the table. */
  readonly given: Readonly<Record<string, unknown>>
  /** A window lies over the page. */
  readonly isCovered: boolean
  /** The page is gone, and its row stands in the table. */
  readonly onShown: (record: string) => void
  /** To the list of what was not saved. */
  readonly onList: () => void
}

export interface RowPage {
  readonly isOpen: boolean
  /** With another row, or the last one when nothing was typed into it. */
  readonly add: () => void
  readonly open: (record: string, path?: string) => void
  readonly panel: ReactElement | null
}

/**
 * The page a new row is filled in on where the table has no room for its number (decision 0024, section 10.7). Which
 * row it shows is held here and not with what writing takes: that is made anew when the rights change.
 */
export function useRowPage(options: RowPageOptions): RowPage {
  const { writes, context, view, store, given, isCovered, onShown, onList } = options
  const { create } = view
  const [at, setAt] = useState<{ readonly record: string; readonly path: string } | null>(null)

  // The table is taken away with the page on it: they are in none of its rows any more.
  const last = useRef({ writes, isOpen: false })
  useLayoutEffect(() => {
    last.current = { writes, isOpen: at !== null }
  })
  useLayoutEffect(
    () => () => {
      const { isOpen, writes: own } = last.current
      if (!isOpen) return
      // The open field first: else the row would go without what is being typed into it.
      own?.leave()
      own?.stand(null)
    },
    [],
  )

  const go = (added: AddedRow | null): void => {
    if (added !== null) setAt({ record: added.row.id, path: added.path })
  }
  const onRow = useCallback((record: string, path: string) => {
    setAt({ record, path })
  }, [])
  const onClose = useCallback(
    (shown: string | null) => {
      setAt(null)
      if (shown !== null) onShown(shown)
    },
    [onShown],
  )
  const number =
    create?.next ??
    view.columns.findLast(({ write }) => write?.key === true)?.path ??
    view.columns[0]?.path ??
    ''
  return {
    isOpen: at !== null,
    add: () => {
      go(writes?.addRow(store.seen().newRows, given) ?? null)
    },
    open: (record, path = number) => {
      setAt({ record, path })
    },
    panel:
      at === null || writes === undefined || create === undefined ? null : (
        <writes.NewRowPage
          {...{ writes, context, create, isCovered, onRow, onClose, onList }}
          {...at}
          name={labelText(create.label, context.locale, '')}
          about={labelText(view.label, context.locale, view.id)}
          columns={view.columns}
          rows={() => store.seen().newRows}
        />
      ),
  }
}
