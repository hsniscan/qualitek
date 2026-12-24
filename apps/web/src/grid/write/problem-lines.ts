import type { CellContext } from '../cell-value.ts'
import type { GridColumn } from '../types.ts'
import { ruleOf, type CellWrites } from './cell-writes.ts'
import { cellsText } from './messages-cells.ts'
import { refusalText, type Refusal, type RefusalCode } from './refusal-text.ts'
import type { DrawnCell, Problem, WritesSeen } from './writes-seen.ts'

// The cells that were not saved, each with why and what can be done (decision 0024, section 4).

export interface ProblemCell {
  readonly record: string
  /** Undefined: it was typed in another table, which has a column that this one has not. */
  readonly column: GridColumn | undefined
  readonly cell: DrawnCell
}

export interface ProblemLine extends ProblemCell {
  readonly key: string
  readonly problem: Problem
}

export const linesOf = (writes: CellWrites): readonly ProblemLine[] =>
  writes.seen().problems.flatMap((problem) =>
    problem.cells.map((cell, at) => ({
      ...{ key: `${problem.id} ${String(at)}`, problem, record: problem.record, cell },
      column: writes.columnAt(cell.spot),
    })),
  )

export const problemCells = ({ problems }: WritesSeen): number =>
  problems.reduce((sum, { cells }) => sum + cells.length, 0)

/** Nothing can be written into the record any more: there is no cell to go to. */
const GONE: ReadonlySet<RefusalCode> = new Set(['record_gone', 'forbidden'])
/** The same once more may go through. */
const AGAIN: ReadonlySet<RefusalCode> = new Set(['server_error'])

export type Remedy = 'gone' | 'again' | 'asked' | 'cell'
export function remedyOf({ cell: { trouble } }: ProblemCell): Remedy {
  if (trouble?.asks !== undefined) return 'asked'
  if (trouble !== null && GONE.has(trouble.code)) return 'gone'
  return trouble !== null && AGAIN.has(trouble.code) ? 'again' : 'cell'
}

const UNKNOWN: GridColumn = { path: '', label: {}, name: {}, type: 'text' }

function clashText(writes: CellWrites, { locale }: CellContext, at: ProblemCell): string {
  const { record, column, cell } = at
  if (cell.trouble?.asks === 'beside') return cellsText(locale, 'beside')
  if (cell.trouble?.asks === 'again') return cellsText(locale, 'again')
  const theirs = column === undefined ? undefined : writes.standsIn(record, column)
  if (theirs === undefined) return cellsText(locale, 'theirs_unknown')
  if (theirs === null) return cellsText(locale, 'theirs_empty')
  return cellsText(locale, 'theirs_now', { value: theirs })
}

export function reasonOf(writes: CellWrites, context: CellContext, at: ProblemCell): Refusal {
  const { column = UNKNOWN, cell } = at
  const { trouble } = cell
  if (trouble?.asks !== undefined) return { text: clashText(writes, context, at), example: null }
  return refusalText(trouble?.code ?? 'program_error', {
    ...{ locale: context.locale, rule: ruleOf(column, context) },
  })
}

/** What the two buttons of a question say. */
export function answersOf(
  writes: CellWrites,
  { locale }: CellContext,
  { record, column, cell }: ProblemCell,
): { readonly theirs: string; readonly mine: string } {
  const now =
    cell.trouble?.asks === 'cell' && column !== undefined
      ? writes.standsIn(record, column)
      : undefined
  const { value } = cell
  const isRead = column !== undefined && value !== undefined
  // As it would stand there, for the two to be compared.
  const mine = isRead ? writes.shownAs(column, value) : cell.text.trim()
  return {
    theirs:
      now === undefined
        ? cellsText(locale, 'keep_as_is')
        : now === null
          ? cellsText(locale, 'keep_empty')
          : cellsText(locale, 'keep_theirs', { value: now }),
    mine:
      mine === null || mine === ''
        ? cellsText(locale, 'write_empty')
        : cellsText(locale, 'write_mine', { value: mine }),
  }
}
