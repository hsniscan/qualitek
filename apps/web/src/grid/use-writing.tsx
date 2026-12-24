import { useCallback, useState, useSyncExternalStore, type ReactElement } from 'react'
import type { CellContext } from './cell-value.ts'
import type { ColumnRequest, GridNow } from './Grid.tsx'
import { HEADING } from './keys.ts'
import type { GridLayout } from './layout.ts'
import type { RowStore } from './row-store.ts'
import type { GridWrites, Hint, ProblemListProps } from './writing.ts'

export interface WritingOptions {
  readonly writes: GridWrites | undefined
  readonly context: CellContext
  readonly layout: GridLayout
  readonly store: RowStore
  readonly now: GridNow | null
  /** Brings a column into the table when it is hidden or folded away. */
  readonly onShow: (path: string) => void
  /** State of the panel itself. */
  readonly onRequest: (request: ColumnRequest) => void
  /** Finds a record by its number; null: this table has no search. */
  readonly onFind: ((key: string) => void) | null
}

export interface WritingAround {
  readonly onHint: (hint: Hint, move: number) => void
  /** Over the lower part of the table. */
  readonly list: ReactElement | null
  /** In the line under the table. */
  readonly status: ReactElement | null
}

const NEVER = (): (() => void) => () => undefined
const NOTHING = (): null => null

interface Aim {
  readonly record: string
  readonly path: string
}

/** What stands around the table while somebody writes in it (decision 0024, section 4). */
export function useWriting(options: WritingOptions): WritingAround {
  const { writes, context, layout, store, now, onShow, onRequest, onFind } = options
  useSyncExternalStore(writes?.subscribe ?? NEVER, writes?.seen ?? NOTHING)
  const [hint, setHint] = useState<{ readonly hint: Hint; readonly move: number } | null>(null)
  const [isListOpen, setIsListOpen] = useState(false)
  const [aim, setAim] = useState<Aim | null>(null)
  const seen = store.seen()

  const onHint = useCallback((next: Hint, move: number) => {
    setHint({ hint: next, move })
  }, [])

  const onClose = useCallback(() => {
    setIsListOpen(false)
  }, [])

  // The row may be on its way: it was looked for by its number.
  const row = aim === null || seen.stale ? null : seen.placeOf(aim.record)
  if (aim !== null && row !== null) {
    const { path } = aim
    setAim(null)
    onRequest({ path, row, edit: { mode: 'fix', typed: null, run: path } })
  }

  if (writes === undefined) return { onHint, list: null, status: null }

  const { active } = now ?? { active: null }
  const placed = active === null ? undefined : layout.columns[active.column]
  const column = placed?.parts.length === 1 ? placed.parts[0] : undefined
  const at =
    active?.record === undefined || active.row === HEADING || column === undefined
      ? null
      : { record: active.record, column }

  const onGoTo: ProblemListProps['onGoTo'] = ({ record, key, path }) => {
    onShow(path)
    if (seen.placeOf(record) === null) onFind?.(key)
    setAim({ record, path })
  }
  const { WriteStatus, ProblemList } = writes
  return {
    onHint,
    list: isListOpen ? (
      <ProblemList
        {...{ writes, context, store, onGoTo }}
        canFind={onFind !== null}
        onClose={onClose}
      />
    ) : null,
    status: (
      <WriteStatus
        {...{ writes, context, isListOpen }}
        active={at}
        hint={hint !== null && hint.move === active?.move ? hint.hint : null}
        onList={setIsListOpen}
        onOutdated={store.renew}
      />
    ),
  }
}
