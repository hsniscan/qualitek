import type { ReactElement } from 'react'
import type { CellContext } from './cell-value.ts'
import type { GridNow } from './Grid.tsx'
import { recordStoodOn } from './row-acts.ts'
import { keepFocus } from './StatusRow.tsx'
import type { GridRow } from './types.ts'
import type { GridWrites } from './writing.ts'

export interface RowHistoryOptions {
  readonly context: CellContext
  readonly writes: GridWrites | undefined
  readonly now: GridNow | null
  /** The card of the row, at its history; null: no card is opened from this table. */
  readonly onHistory: ((record: GridRow) => void) | null
}

/** Beside what the cell they stand on says: the way to the history of its row (decision 0029, section 5). */
export function RowHistoryButton(options: RowHistoryOptions): ReactElement | null {
  const { context, writes, now, onHistory } = options
  const record = recordStoodOn(now, writes)
  if (record === null || onHistory === null) return null
  return (
    <button
      type="button"
      className="button-quiet row-history"
      onMouseDown={keepFocus}
      onClick={() => {
        // An open cell stays open until the card takes the focus, by which it is written (decision 0024, section 1).
        onHistory(record)
      }}
    >
      {context.t('grid_history')}
    </button>
  )
}
