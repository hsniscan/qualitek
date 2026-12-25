import type { ReactElement } from 'react'
import { isByFinger } from '../by-finger.ts'
import { cellText, cellView } from '../cell-value.ts'
import type { CellTipProps } from '../writing.ts'
import { cellWrites } from './cell-writes.ts'
import { cellsText } from './messages-cells.ts'
import { notSaved, reasonOf } from './problem-lines.ts'

interface ProblemTextProps extends CellTipProps {
  /** It stands in the sheet of the cell, beside the buttons. */
  readonly isSheet?: boolean
}

/** What is wrong with what was typed, how it is written right, and what stands there still. */
export function ProblemText(props: ProblemTextProps): ReactElement | null {
  const { context, column, record } = props
  const { locale } = context
  const writes = cellWrites(props.writes)
  const problem = writes.problemAt(record, column)
  if (problem === null) return null
  const { text, example } = reasonOf(writes, context, { record: record.id, column, cell: problem })
  const stands =
    record.isNew === 'draft'
      ? (writes.standsIn(record.id, column) ?? null)
      : cellText(cellView(writes.known(record.id) ?? record, column, context), context)
  const isAsked = problem.state === 'asked'
  // The other questions say themselves what stands there. This one would hide that somebody has changed it.
  const isShared = problem.trouble?.asks === 'shares'
  // There is no Esc on a phone.
  const way = props.isSheet === true ? '_sheet' : isByFinger() ? '_touch' : ''
  return (
    <>
      <p className="cell-problem">{text}</p>
      {example === null ? null : <p>{example}</p>}
      {isAsked ? (
        <p>{cellsText(locale, 'decide', { button: notSaved(writes.seen(), locale) })}</p>
      ) : null}
      {problem.isOfRow === true || problem.isCarried === true ? (
        <p>{cellsText(locale, 'row_waits')}</p>
      ) : isAsked && !isShared ? null : (
        <p>
          {stands === null
            ? cellsText(locale, `stands_empty${way}`)
            : cellsText(locale, `stands${way}`, { value: stands })}
        </p>
      )}
    </>
  )
}
