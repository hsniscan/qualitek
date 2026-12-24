import type { ReactElement } from 'react'
import { cellText, cellView } from '../cell-value.ts'
import type { CellTipProps } from '../writing.ts'
import { cellWrites } from './cell-writes.ts'
import { cellsText } from './messages-cells.ts'
import { problemCells, reasonOf } from './problem-lines.ts'

/** What is wrong with what was typed, how it is written right, and what stands there still. */
export function ProblemText(props: CellTipProps): ReactElement | null {
  const { context, column, record } = props
  const { locale } = context
  const writes = cellWrites(props.writes)
  const problem = writes.problemAt(record, column)
  if (problem === null) return null
  const { text, example } = reasonOf(writes, context, { record: record.id, column, cell: problem })
  const stands = cellText(cellView(writes.known(record.id) ?? record, column, context), context)
  const isAsked = problem.state === 'asked'
  return (
    <>
      <p className="cell-problem">{text}</p>
      {example === null ? null : <p>{example}</p>}
      {isAsked ? (
        <p>{cellsText(locale, 'decide', { n: problemCells(writes.seen()) })}</p>
      ) : (
        <p>
          {stands === null
            ? cellsText(locale, 'stands_empty')
            : cellsText(locale, 'stands', { value: stands })}
        </p>
      )}
    </>
  )
}
