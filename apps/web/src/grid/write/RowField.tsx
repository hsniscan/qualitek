import type { KeyboardEvent, ReactElement, ReactNode } from 'react'
import { cellText, cellView, type CellContext } from '../cell-value.ts'
import { letterOf } from '../keys.ts'
import type { GridColumn, GridRow } from '../types.ts'
import type { CellOver } from '../writing.ts'
import { columnName, spotOf, type CellWrites } from './cell-writes.ts'
import { cellsText } from './messages-cells.ts'
import { openText } from './messages-open.ts'
import { pageText } from './messages-page.ts'
import { answersOf, linesOf, reasonOf, remedyOf } from './problem-lines.ts'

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

/** One field of a new row: its name, what stands in it, and under it what is wrong with that. */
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
  const whyId = `${id}-why`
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
      <div id={whyId}>
        <Why {...{ writes, context, column }} record={read.id} />
      </div>
      {children}
    </li>
  )
}

/** What is wrong with what stands there, and what can be answered to it without opening it. */
function Why({
  writes,
  context,
  column,
  record,
}: Pick<RowFieldProps, 'writes' | 'context' | 'column'> & {
  readonly record: string
}): ReactElement | null {
  const { locale } = context
  const spot = spotOf(column)
  const line = linesOf(writes).find((one) => one.record === record && one.column === column)
  if (spot === null || line === undefined || line.cell.trouble?.code === 'required') return null
  // Asked over the fields.
  const isAsked = writes
    .missing()
    .some(({ waiting }) => waiting.some((one) => one.record === record && one.path === column.path))
  if (isAsked) return null
  const { text, example } = reasonOf(writes, context, line)
  const { problem, cell } = line
  const answer = ((): { readonly label: string; readonly give: () => void } | null => {
    switch (remedyOf(writes, line)) {
      case 'asked':
        return {
          label: answersOf(writes, context, line).mine,
          give: () => {
            writes.store.insist(problem.id)
          },
        }
      case 'seek':
        return {
          label: openText(locale, 'seek'),
          give: () => {
            writes.seekAgain(problem, cell, column)
          },
        }
      case 'again':
        return cell.isOfRow === true
          ? null
          : {
              label: cellsText(locale, 'retry'),
              give: () => {
                writes.store.retry(problem.id)
              },
            }
      default:
        return null
    }
  })()
  return (
    <>
      <p role="alert" className="row-field-why">
        {example === null ? text : `${text} ${example}`}
      </p>
      {answer === null ? null : (
        <button type="button" className="button-secondary row-field-answer" onClick={answer.give}>
          {answer.label}
        </button>
      )}
    </>
  )
}
