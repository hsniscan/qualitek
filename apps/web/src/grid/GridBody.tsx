import type { ReactElement, Ref } from 'react'
import type { CellContext } from './cell-value.ts'
import { GridRowView } from './GridRowView.tsx'
import { HEADING } from './keys.ts'
import { rowTop, type BandAt, type GridLayout, type GridWindow } from './layout.ts'
import type { OpenCard } from './row-card.ts'
import { rowName } from './row-name.ts'
import type { RowsSeen } from './row-store.ts'
import type { ActiveCell } from './use-active-cell.ts'
import type { Editing } from './use-editing.ts'
import type { GridWrites } from './writing.ts'

export interface GridBodyProps {
  readonly context: CellContext
  readonly layout: GridLayout
  readonly rowHeight: number
  readonly band: BandAt
  readonly drawn: GridWindow
  readonly total: number
  /** Nothing is known of the list yet: how high its empty lines stand; null once something is. */
  readonly unread: number | null
  readonly seen: RowsSeen
  readonly active: ActiveCell | null
  readonly cellRef: Ref<HTMLDivElement>
  readonly writes: GridWrites | undefined
  /** Cells this person cannot write are told apart. */
  readonly marksLocked: boolean
  readonly editing: Editing
  readonly onCard: OpenCard | null
  readonly inCard: string | null
}

/** The rows in the window, and the one somebody stands on wherever it is: the focus is in it. */
function rowsOf({ firstRow, endRow }: GridWindow, active: ActiveCell | null): readonly number[] {
  const rows = Array.from({ length: Math.max(0, endRow - firstRow) }, (_, i) => firstRow + i)
  return active === null || rows.includes(active.row)
    ? rows
    : [...rows, active.row].toSorted((one, other) => one - other)
}

export function GridBody(props: GridBodyProps): ReactElement {
  const { context, layout, rowHeight, band, drawn, total, unread, seen, cellRef } = props
  const { writes, marksLocked, editing } = props
  const active = props.active?.row === HEADING ? null : props.active
  const { firstColumn, endColumn } = drawn
  return (
    <div
      className="grid-body"
      role="rowgroup"
      style={{ height: unread ?? rowTop(total, rowHeight, band) }}
    >
      {layout.edges.map((left) => (
        <i
          key={left}
          role="presentation"
          className="grid-line"
          style={{ left: layout.frozenWidth + left }}
        />
      ))}
      {band === null || writes === undefined ? null : (
        <div
          role="presentation"
          className="grid-new-band"
          style={{ top: rowTop(band, rowHeight), height: rowHeight }}
        >
          <writes.NewRowsBand context={context} />
        </div>
      )}
      {rowsOf(drawn, active).map((row) => {
        const isActive = row === active?.row
        const record = isActive ? active.record : seen.rowAt(row)
        return (
          // By the record: whatever comes in above it, its cells stay the same elements.
          <GridRowView
            key={record === undefined ? `at ${String(row)}` : rowName(record)}
            {...{ context, layout, firstColumn, endColumn, row, record, writes }}
            top={rowTop(row, rowHeight, band)}
            marksLocked={marksLocked}
            onCard={props.onCard}
            isInCard={record !== undefined && record.id === props.inCard}
            over={record === undefined ? null : (writes?.over(record) ?? null)}
            editing={isActive && editing.start !== null ? editing : null}
            waits={isActive ? (editing.waits?.text ?? null) : null}
            active={isActive ? active.column : null}
            cellRef={isActive ? cellRef : undefined}
          />
        )
      })}
    </div>
  )
}
