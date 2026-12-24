import type { CellContext } from '../cell-value.ts'
import type { GridColumn } from '../types.ts'
import { isNamed } from './cell-names.ts'
import { columnName, ruleOf, type CellWrites } from './cell-writes.ts'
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
const AGAIN: ReadonlySet<RefusalCode> = new Set(['server_error', 'ground_left', 'lookup_closed'])

export type Remedy = 'gone' | 'again' | 'asked' | 'empty' | 'cell'
export function remedyOf(writes: CellWrites, at: ProblemCell): Remedy {
  const { trouble } = at.cell
  if (trouble?.asks !== undefined) return 'asked'
  if (misfits(writes, at).length > 0) return 'empty'
  if (trouble !== null && GONE.has(trouble.code)) return 'gone'
  return trouble !== null && AGAIN.has(trouble.code) ? 'again' : 'cell'
}

/**
 * The other cells of the row that do not fit what was typed and may be emptied for it (decision 0024, section 3): they
 * name something that stands on what is named here. Empty: nothing of the kind, or this person may not.
 */
export function misfits(
  writes: CellWrites,
  { record, column, cell: { trouble, value } }: ProblemCell,
): readonly GridColumn[] {
  const field = column?.write?.field
  const row = writes.known(record)
  if (trouble?.code !== 'link_mismatch' || field === undefined || row === null) return []
  // A value that is not known is not sent, and one that empties fits everything.
  if (typeof value !== 'string') return []
  const others = [...new Set((trouble.fields ?? []).map(({ path }) => path))].filter(
    (path) => path !== field,
  )
  const found = others.map((path) =>
    writes.columns.find(({ write }) => {
      const isBelow = write?.field === path && write.within?.includes(field) === true
      return isBelow && !write.required && row.can?.writable.includes(path) === true
    }),
  )
  return found.every((one) => one !== undefined) ? found : []
}

const UNKNOWN: GridColumn = { path: '', label: {}, name: {}, type: 'text' }

function clashText(writes: CellWrites, { locale }: CellContext, at: ProblemCell): string {
  const { record, column, cell } = at
  // Of two that go together only the other one may have been changed.
  if (cell.trouble?.asks === 'beside' || cell.isAsBefore === true)
    return cellsText(locale, 'beside')
  if (cell.trouble?.asks === 'again') return cellsText(locale, 'again')
  const theirs = column === undefined ? undefined : writes.standsIn(record, column)
  if (theirs === undefined) return cellsText(locale, 'theirs_unknown')
  if (theirs === null) return cellsText(locale, 'theirs_empty')
  return cellsText(locale, 'theirs_now', { value: theirs })
}

/** "Spool: SP-01 …": which cell does not fit, by name, and the question whether it is to be emptied. */
function misfitText(
  writes: CellWrites,
  context: CellContext,
  { record, column = UNKNOWN }: ProblemCell,
  others: readonly GridColumn[],
): string {
  const { locale } = context
  const other = others.map((one) => columnName(one, context)).join(context.t('list_separator'))
  const [only, ...more] = others
  const value = only === undefined || more.length > 0 ? null : writes.standsIn(record, only)
  const said = { other, ground: columnName(column, context) }
  return value == null
    ? cellsText(locale, 'mismatch_unnamed', said)
    : cellsText(locale, 'mismatch_named', { ...said, value })
}

export function reasonOf(writes: CellWrites, context: CellContext, at: ProblemCell): Refusal {
  const { column = UNKNOWN, cell } = at
  const { trouble } = cell
  const isShared = trouble?.asks === 'shares'
  if (trouble?.asks !== undefined && !isShared)
    return { text: clashText(writes, context, at), example: null }
  const others = misfits(writes, at)
  if (others.length > 0) return { text: misfitText(writes, context, at, others), example: null }
  return refusalText(trouble?.code ?? 'program_error', {
    ...{ locale: context.locale, rule: ruleOf(column, context) },
    ...{ target: columnName(column, context), ground: writes.groundOf(column) },
  })
}

/** What the two buttons of a question say. */
export function answersOf(
  writes: CellWrites,
  { locale }: CellContext,
  { record, column, cell }: ProblemCell,
): { readonly theirs: string; readonly mine: string } {
  if (cell.trouble?.asks === 'shares')
    return { theirs: cellsText(locale, 'drop'), mine: cellsText(locale, 'share_it') }
  const now =
    cell.trouble?.asks === 'cell' && column !== undefined
      ? writes.standsIn(record, column)
      : undefined
  const { value } = cell
  const isRead = column !== undefined && value !== undefined
  // As it would stand there, for the two to be compared.
  const mine = !isRead
    ? writes.typedIn(cell)
    : isNamed(column) && value !== null
      ? writes.typedIn(cell)
      : writes.shownAs(column, value)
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
