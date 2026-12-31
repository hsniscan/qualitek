import { useCallback, useEffect, useLayoutEffect, useState, type ReactElement } from 'react'
import { labelText } from '../ui/show.ts'
import type { CellContext } from './cell-value.ts'
import type { RowStore } from './row-store.ts'
import type { GridView } from './types.ts'
import type { AddedRow, GridWrites } from './writing.ts'

/** Where the person is on the page of a new row. */
interface RowPlace {
  readonly record: string
  readonly path: string
  readonly isMoreOpen?: boolean
}
interface KeptPage extends RowPlace {
  readonly writes: GridWrites | undefined
}
/**
 * The page that is open, held by whoever draws the table anew: read again, for the rights or the table are others now,
 * it comes back with its page over it, and the row goes nowhere meanwhile (decision 184).
 */
export interface RowPageKeeper {
  readonly page: () => KeptPage | null
  readonly keep: (page: KeptPage | null) => void
}
function createKeeper(): RowPageKeeper {
  let kept: KeptPage | null = null
  return {
    page: () => kept,
    keep: (page) => {
      kept = page
    },
  }
}

/** `isStaying`: the table is there, or is to come back. Once it is not, they are in none of its rows any more. */
export function useRowPageKeeper(isStaying: boolean): RowPageKeeper {
  const [keeper] = useState(createKeeper)
  // Behind the layout effects of the table, which goes with the same drawing: it has closed its open field by then.
  useEffect(
    () => () => {
      keeper.page()?.writes?.stand(null)
      keeper.keep(null)
    },
    [keeper, isStaying],
  )
  return keeper
}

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
  /** Left out: with the table its page is gone for good. */
  readonly keeper: RowPageKeeper | undefined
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
  const { writes, context, view, store, given, isCovered, onShown, onList, keeper } = options
  const { create } = view
  const [ownKeeper] = useState(createKeeper)
  const kept = keeper ?? ownKeeper
  const [at, setAt] = useState<RowPlace | null>(() => (create === undefined ? null : kept.page()))

  useLayoutEffect(() => {
    // Back as a table nobody writes in: nothing else here lets go of the row.
    if (at === null && writes === undefined) kept.page()?.writes?.stand(null)
  }, [kept, at, writes])
  useLayoutEffect(() => {
    kept.keep(at === null ? null : { ...at, writes: kept.page()?.writes })
  }, [kept, at])
  useLayoutEffect(() => {
    const page = kept.page()
    // While what writing takes is made anew there is none: the row is still held by the one before.
    if (page !== null && writes !== undefined) kept.keep({ ...page, writes })
  }, [kept, at, writes])
  useLayoutEffect(
    () => () => {
      const own = kept.page()?.writes
      // The open field first: else the row would go without what is being typed into it.
      own?.leave()
      if (keeper === undefined) own?.stand(null)
    },
    [kept, keeper],
  )
  const onPlace = useCallback(
    (place: RowPlace) => {
      const page = kept.page()
      if (page?.record === place.record) kept.keep({ ...page, ...place })
    },
    [kept],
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
          {...{ writes, context, create, isCovered, onRow, onClose, onList, onPlace }}
          {...{ record: at.record, path: at.path, isMoreOpen: at.isMoreOpen === true }}
          name={labelText(create.label, context.locale, '')}
          about={labelText(view.label, context.locale, view.id)}
          columns={view.columns}
          rows={() => store.seen().newRows}
        />
      ),
  }
}
