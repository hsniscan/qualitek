import { memo, type CSSProperties, type ReactElement, type Ref } from 'react'
import { cellText, cellView, type CellContext } from './cell-value.ts'
import { CellContent } from './CellContent.tsx'
import { rowTop, type GridLayout, type PlacedColumn } from './layout.ts'
import type { GridRow } from './types.ts'

export interface GridRowViewProps {
  readonly context: CellContext
  readonly layout: GridLayout
  /** Undefined: not read yet. */
  readonly record: GridRow | undefined
  /** Its place in the list, from 0. */
  readonly row: number
  readonly rowHeight: number
  readonly firstColumn: number
  readonly endColumn: number
  /** The column of the active cell, which is drawn wherever the table is scrolled to; or none. */
  readonly active: number | null
  readonly cellRef?: Ref<HTMLDivElement> | undefined
}

const boxOf = ({ left, width }: PlacedColumn, before: number): CSSProperties => ({
  left: left + before,
  width,
})

interface CellProps {
  readonly context: CellContext
  readonly record: GridRow
  readonly column: PlacedColumn
  readonly at: number
  readonly before: number
  readonly active: boolean
  readonly cellRef: Ref<HTMLDivElement> | undefined
  /** The last of the frozen columns: with those before it, it says which record this is. */
  readonly isNumber: boolean
}

/** The number a record was found by when that is no longer its own: the parts that are others now. */
function oldKeyText(key: string, old: NonNullable<GridRow['oldKey']>, t: CellContext['t']): string {
  const now = key.split(' / ')
  const parts = old.map((part) => (typeof part === 'string' ? part : t('grid_old_key_other')))
  const others = parts.filter((part) => !now.includes(part))
  return t('grid_old_key', { key: (others.length === 0 ? parts : others).join(' / ') })
}

function Cell(props: CellProps): ReactElement {
  const { context, record, column, at, before, active, cellRef, isNumber } = props
  const { t } = context
  const parts = column.parts.map((part) => cellView(record, part, context))
  const only = column.parts.length === 1 ? column.parts[0] : undefined
  const isEmpty = parts.every(({ kind }) => kind === 'empty')
  const isClosed = parts.every(({ kind }) => kind === 'closed')
  const { oldKey } = record
  const was = isNumber && oldKey !== undefined ? oldKeyText(record.key, oldKey, t) : null
  const look = [
    'grid-cell',
    ...(isClosed ? ['is-closed'] : []),
    ...(was === null || only === undefined ? [] : ['has-old-key']),
  ]
  return (
    <div
      ref={active ? cellRef : undefined}
      role="gridcell"
      aria-colindex={at + 1}
      // Of the cell somebody stands on; the others are read by their text, and most are empty.
      aria-label={active && isEmpty ? t('grid_empty') : undefined}
      tabIndex={active ? 0 : undefined}
      data-column={at}
      className={look.join(' ')}
      style={boxOf(column, before)}
    >
      {only === undefined ? (
        <MergedKey {...{ context, record, column, was }} />
      ) : (
        <CellContent t={t} view={parts[0] ?? { kind: 'empty' }} />
      )}
      {was === null || only === undefined ? null : (
        <>
          {' '}
          <span className="grid-old-key" title={was}>
            {was}
          </span>
        </>
      )}
    </div>
  )
}

/** Every frozen column in one, on a narrow screen: the last says which record it is, the others where. */
function MergedKey({
  context,
  record,
  column,
  was,
}: Pick<CellProps, 'context' | 'record' | 'column'> & {
  readonly was: string | null
}): ReactElement {
  const texts = column.parts.map((part) => cellText(cellView(record, part, context), context))
  const under = texts.slice(0, -1).filter((text) => text !== null)
  return (
    <>
      <span className="grid-key">{texts.at(-1)}</span>{' '}
      <span className="grid-key-detail">
        {[under.join(' / '), ...(was === null ? [] : [was])].join(' · ')}
      </span>
    </>
  )
}

/** A row that is still on its way is one thing on the screen, not ninety. */
function Waiting({ context, layout, active, cellRef }: GridRowViewProps): ReactElement {
  return (
    <div className="grid-frozen" role="presentation" style={{ width: layout.frozenWidth }}>
      <div
        ref={active === null ? undefined : cellRef}
        role="gridcell"
        aria-colindex={1}
        tabIndex={active === null ? undefined : 0}
        className="grid-waiting"
      >
        <span className="visually-hidden">{context.t('grid_loading_row')}</span>
      </div>
    </div>
  )
}

export const GridRowView = memo(function GridRowView(props: GridRowViewProps): ReactElement {
  const { context, layout, record, row, rowHeight, active, cellRef } = props
  const { columns, frozenCount, frozenWidth, scrollWidth } = layout
  const cell = (at: number, before: number): ReactElement | null => {
    const column = columns[at]
    if (record === undefined || column === undefined) return null
    const isNumber = at === Math.max(0, frozenCount - 1)
    const own = { context, record, column, at, before, active: at === active, cellRef, isNumber }
    return <Cell key={column.id} {...own} />
  }
  const drawn = Array.from(
    { length: Math.max(0, props.endColumn - props.firstColumn) },
    (_, i) => props.firstColumn + i,
  )
  const apart = active !== null && active >= frozenCount && !drawn.includes(active) ? [active] : []
  return (
    <div
      role="row"
      // The headings are the first row.
      aria-rowindex={row + 2}
      data-row={row}
      className="grid-row"
      style={{ top: rowTop(row, rowHeight), width: frozenWidth + scrollWidth }}
    >
      {record === undefined ? (
        <Waiting {...props} />
      ) : (
        <>
          <div className="grid-frozen" role="presentation" style={{ width: frozenWidth }}>
            {columns.slice(0, frozenCount).map((_, at) => cell(at, 0))}
          </div>
          {[...drawn, ...apart].toSorted((a, b) => a - b).map((at) => cell(at, frozenWidth))}
        </>
      )}
    </div>
  )
})
