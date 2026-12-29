import { useContext, type ReactElement } from 'react'
import { labelText } from '../../ui/show.ts'
import { isByFinger } from '../by-finger.ts'
import { OpenRecord } from '../open-record.ts'
import type { CellTipProps } from '../writing.ts'
import { cellWrites } from './cell-writes.ts'
import { cellsText } from './messages-cells.ts'
import { openText } from './messages-open.ts'
import { pageText } from './messages-page.ts'
import { notSaved, reasonOf } from './problem-lines.ts'

interface ProblemTextProps extends CellTipProps {
  /** It stands in the sheet of the cell, beside the buttons. */
  readonly isSheet?: boolean
  /** On the page of a new row: there is no table under it. */
  readonly isOnPage?: boolean
  /** On the card of a record, beside the buttons that answer it. */
  readonly isInCard?: boolean
}

/** What is wrong with what was typed, how it is written right, and what stands there still. */
export function ProblemText(props: ProblemTextProps): ReactElement | null {
  const { context, column, record } = props
  const { locale } = context
  const writes = cellWrites(props.writes)
  const open = useContext(OpenRecord)
  const problem = writes.problemAt(record, column)
  if (problem === null) return null
  const missing = writes
    .missing()
    .find(({ waiting }) =>
      waiting.some((one) => one.record === record.id && one.path === column.path),
    )
  const { isOnPage = false, isInCard = false } = props
  const tipOpen = (button: string): string =>
    isOnPage ? pageText(locale, 'tip_open', { button }) : openText(locale, 'tip_open', { button })
  // No record is opened from there: only that there is none is said.
  if (missing !== undefined && !isInCard) {
    const { opens, number } = missing
    const type = labelText(opens.label, locale, opens.type)
    return (
      <>
        <p className="cell-question">{openText(locale, 'tip', { number })}</p>
        {open === null ? null : <p>{tipOpen(openText(locale, 'open', { type }))}</p>}
      </>
    )
  }
  const { text, example } = reasonOf(writes, context, { record: record.id, column, cell: problem })
  const stands = writes.standsUnder(record, column)
  const isAsked = problem.state === 'asked'
  // The other questions say themselves what stands there. This one would hide that somebody has changed it.
  const isShared = problem.trouble?.asks === 'shares'
  // There is no Esc on a phone.
  const way = props.isSheet === true || isInCard ? '_sheet' : isByFinger() ? '_touch' : ''
  return (
    <>
      <p className="cell-problem">{text}</p>
      {example === null ? null : <p>{example}</p>}
      {isAsked && !isInCard ? (
        <p>
          {isOnPage
            ? pageText(locale, 'decide')
            : cellsText(locale, 'decide', { button: notSaved(writes, locale) })}
        </p>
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
