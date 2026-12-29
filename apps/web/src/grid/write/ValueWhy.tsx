import type { ReactElement } from 'react'
import { TIP_ID, type ValueWhyProps } from '../writing.ts'
import { cellWrites } from './cell-writes.ts'
import { cellsText } from './messages-cells.ts'
import { linesOf } from './problem-lines.ts'
import { Actions } from './ProblemList.tsx'
import { ProblemText } from './ProblemText.tsx'
import { hintText } from './WriteStatus.tsx'

/**
 * Under a value on the card of a record (decision 0032, "Parça Y"): why nothing was taken, why it was not saved with what
 * can be answered to that, or why it is to be looked at. Null: there is nothing to say.
 */
export function ValueWhy(props: ValueWhyProps): ReactElement | null {
  const { context, column, record, hint, isOpen, onAnswered } = props
  const { locale } = context
  const writes = cellWrites(props.writes)
  const line = linesOf(writes).find((one) => one.record === record.id && one.column === column)
  const warning = writes.warningAt(record, column)
  const said =
    hint === null ? null : (
      <p role="alert" className="cell-problem">
        {hintText(hint, context)}
      </p>
    )
  if (line !== undefined)
    return (
      <div className="record-why" data-why={column.path}>
        {said}
        <div id={isOpen ? TIP_ID : undefined}>
          <ProblemText {...{ writes, context, column, record }} isInCard />
        </div>
        <span className="problem-actions">
          <Actions
            {...{ writes, context, line, onAnswered }}
            name=""
            onGoTo={null}
            onHolder={null}
          />
        </span>
      </div>
    )
  if (said === null && warning === null) return null
  return (
    <div className="record-why" data-why={column.path}>
      {said}
      {warning === null ? null : <p className="record-warned">{cellsText(locale, warning)}</p>}
    </div>
  )
}
