import type { ReactElement } from 'react'
import type { CellContext } from '../cell-value.ts'
import type { GridColumn } from '../types.ts'
import type { CellWrites } from './cell-writes.ts'
import { cellsText } from './messages-cells.ts'
import { openText } from './messages-open.ts'
import { answersOf, linesOf, reasonOf, remedyOf, type ProblemLine } from './problem-lines.ts'

/** What there is to say of a field that is wrong; null: nothing, or it is said elsewhere. */
export function whyAt(writes: CellWrites, record: string, column: GridColumn): ProblemLine | null {
  const line = linesOf(writes).find((one) => one.record === record && one.column === column)
  // That it is empty stands in the field itself.
  if (line === undefined || line.cell.trouble?.code === 'required') return null
  // Asked by a question of its own.
  const isAsked = writes
    .missing()
    .some(({ waiting }) => waiting.some((one) => one.record === record && one.path === column.path))
  return isAsked ? null : line
}

export interface FieldWhyProps {
  readonly writes: CellWrites
  readonly context: CellContext
  readonly column: GridColumn
  readonly line: ProblemLine
  /** Where it does not stand under its field: what that is called. */
  readonly name?: string
}

/** What is wrong with what stands there, and what can be answered to it without opening it. */
export function FieldWhy({ writes, context, column, line, name }: FieldWhyProps): ReactElement {
  const { locale } = context
  const { text, example } = reasonOf(writes, context, line)
  const { problem, cell } = line
  const answer = ((): { readonly label: string; readonly give: () => void } | null => {
    if (cell.isUnread === true) return null
    switch (remedyOf(writes, line)) {
      case 'asked':
        return {
          label: answersOf(writes, context, line).mine,
          give: () => {
            writes.insist(line)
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
  const said = example === null ? text : `${text} ${example}`
  return (
    <>
      <p role="alert" className="row-field-why">
        {name === undefined || said.startsWith(name) ? said : `${name}: ${said}`}
      </p>
      {answer === null ? null : (
        <button type="button" className="button-secondary row-field-answer" onClick={answer.give}>
          {answer.label}
        </button>
      )}
    </>
  )
}
