import type { KeyboardEvent, ReactElement, ReactNode } from 'react'
import { cellText, cellView, type CellContext } from '../cell-value.ts'
import { letterOf } from '../keys.ts'
import type { GridColumn, GridRow } from '../types.ts'
import type { CellOver } from '../writing.ts'
import { isNamed } from './cell-names.ts'
import { columnName, type CellWrites } from './cell-writes.ts'
import { FieldWhy, whyAt } from './FieldWhy.tsx'
import { pageText } from './messages-page.ts'

export interface RowFieldProps {
  readonly writes: CellWrites
  readonly context: CellContext
  readonly column: GridColumn
  /** As it was read, and with what was typed into it. */
  readonly read: GridRow
  readonly row: GridRow
  readonly cover: CellOver | undefined
  /** Nothing is in it, and they have asked for the row to be saved. */
  readonly isMissing: boolean
  readonly isMarked: boolean
  /** The server writes it, and this person nothing else. */
  readonly isLocked: boolean
  readonly id: string
  /** `letter`: typed on it, with a keyboard. */
  readonly onOpen: (letter: string | null) => void
  /** Its box, while it is open. */
  readonly children: ReactNode
}

/** Behind a number that no record has and that can be opened, as in the table. */
const ASKS = '?'

/** Of a field and of what is wrong with it, wherever that stands. */
export const whyIdOf = (id: string): string => `${id}-why`

/**
 * One field of a new row: its name, what stands in it, and under it what is wrong with that. Of a name only the server
 * knows, and its answer may come while they are at another field: that is said at the foot (RowPageNotes.tsx).
 */
export function RowField(props: RowFieldProps): ReactElement {
  const { writes, context, column, read, row, cover, isMissing, isMarked, isLocked } = props
  const { id, onOpen, children } = props
  const name = columnName(column, context)
  const isWrong = cover?.look === 'refused' || isMissing
  const isAsking = cover?.look === 'asks'
  const text = cover?.text ?? cellText(cellView(row, column, context), context) ?? ''
  const shown = isMissing || cover?.isMissing === true ? context.t('grid_required') : text
  const hint = isAsking ? ASKS : null
  const came =
    cover?.look === 'carried' && text !== '' ? pageText(context.locale, 'came_one') : null
  const whyId = whyIdOf(id)
  const why = isNamed(column) ? null : whyAt(writes, read.id, column)
  const look = [
    'row-field',
    ...(isMarked ? ['is-marked'] : []),
    ...(isWrong ? ['is-refused'] : cover === undefined ? [] : [`is-${cover.look}`]),
  ]
  const line = (
    <>
      <span className="row-field-name">{name}</span>
      <span className="row-field-value">
        {shown}
        {/* Colour is not the only sign. */}
        {hint === null ? null : <span className="grid-asks">{hint}</span>}
      </span>
      {/* Nor are italics. */}
      {came === null ? null : <span className="visually-hidden">{came}</span>}
    </>
  )
  return (
    <li data-field={column.path} className={look.join(' ')}>
      {isLocked ? (
        <div id={id} className="row-field-line is-locked">
          {line}
        </div>
      ) : (
        <button
          type="button"
          id={id}
          className="row-field-line"
          aria-haspopup="dialog"
          aria-describedby={isWrong ? whyId : undefined}
          onClick={() => {
            onOpen(null)
          }}
          onKeyDown={(event: KeyboardEvent) => {
            const letter = letterOf(event, event.getModifierState('AltGraph'))
            if (letter === null || letter === ' ') return
            event.preventDefault()
            onOpen(letter)
          }}
        >
          {line}
        </button>
      )}
      {why === null ? null : (
        <div id={whyId}>
          <FieldWhy {...{ writes, context, column }} line={why} />
        </div>
      )}
      {children}
    </li>
  )
}
