import { cellView, isPlain, type CellContext } from '../cell-value.ts'
import { labelText } from '../../ui/show.ts'
import type { GridColumn } from '../types.ts'
import { isNamed } from './cell-names.ts'
import { spotKey } from './cell-spot.ts'
import { columnName, ruleOf, type CellWrites } from './cell-writes.ts'
import { cardCellsAt, tableCellsOf } from './made-cells.ts'
import { cellsText } from './messages-cells.ts'
import { openText } from './messages-open.ts'
import type { MissingWaited } from './openings.ts'
import { refusalText, type Refusal, type RefusalCode } from './refusal-text.ts'
import type { DrawnCell, Problem } from './writes-seen.ts'

// The cells that were not saved, each with why and what can be done (decision 0024, section 4).

export interface ProblemCell {
  readonly record: string
  /** Undefined: it was typed in another table, which has a column that this one has not, or the column is gone. */
  readonly column: GridColumn | undefined
  readonly cell: DrawnCell
}

export interface ProblemLine extends ProblemCell {
  readonly key: string
  readonly cell: Problem['cells'][number]
  readonly problem: Problem
  /** Of the cells the column is one of: these, or those of the card it was typed on. */
  readonly by: CellWrites
  /** These have no such column: there is no cell here to go to. */
  readonly isElsewhere: boolean
}

export const linesOf = (writes: CellWrites): readonly ProblemLine[] =>
  writes.seen().problems.flatMap((problem) =>
    problem.cells.map((cell, at) => {
      const own = writes.columnAt(cell.spot, problem.view)
      const by =
        (own === undefined ? cardCellsAt(writes.store, problem.view, cell.spot) : undefined) ??
        writes
      return {
        ...{
          key:
            cell.isOfRow === true
              ? `${problem.id} ${spotKey(cell.spot)}`
              : `${problem.id} ${String(at)}`,
          problem,
          record: problem.record,
          cell,
        },
        ...{ by, isElsewhere: own === undefined },
        column: own ?? by.columnAt(cell.spot, problem.view),
      }
    }),
  )

/** What the column of the cell is called; also of one that is gone by now. Empty: nobody knows. */
export const headingOf = ({ column, cell }: ProblemCell, context: CellContext): string =>
  column === undefined
    ? labelText(cell.heading ?? {}, context.locale, '')
    : columnName(column, context)

/** What is not saved: the numbers that are asked about, each once, and what is wrong beside them. */
export interface Unsaved {
  readonly missing: readonly MissingWaited[]
  readonly lines: readonly ProblemLine[]
}
export function unsavedOf(writes: CellWrites): Unsaved {
  const missing = writes.missing()
  const asked = new Set(
    missing.flatMap(({ waiting }) => waiting.map(({ record, path }) => `${record} ${path}`)),
  )
  const isAsked = ({ record, column, cell }: ProblemLine): boolean =>
    cell.notFound !== undefined && asked.has(`${record} ${column?.path ?? ''}`)
  return { missing, lines: linesOf(writes).filter((line) => !isAsked(line)) }
}

/**
 * "1 row and 2 cells not saved"; empty: there is nothing. Of new rows that are not saved the rows are counted. Not what
 * only waits for a number that is asked about.
 */
export function notSaved(writes: CellWrites, locale: CellContext['locale']): string {
  const { stuckRows } = writes.seen()
  const { missing, lines } = unsavedOf(writes)
  const wrong = new Set(lines.map(({ record }) => record))
  const waiting = new Set(missing.flatMap((one) => one.waiting.map(({ record }) => record)))
  const rows = [...stuckRows].filter((record) => wrong.has(record) || !waiting.has(record)).length
  const n = lines.filter(({ record }) => !stuckRows.has(record)).length
  if (rows === 0) return n === 0 ? '' : cellsText(locale, 'not_saved', { n })
  return cellsText(locale, n === 0 ? 'rows_not_saved' : 'rows_and_cells_not_saved', { rows, n })
}

/** The heading of the list. */
export const allNotSaved = (writes: CellWrites, locale: CellContext['locale']): string =>
  [missingText(writes.missing(), locale), notSaved(writes, locale)]
    .filter((text) => text !== '')
    .join(' · ')

/** "2 numbers were not found", or which one it is and how many rows wait for it. */
export function missingText(
  missing: readonly MissingWaited[],
  locale: CellContext['locale'],
): string {
  const [first, ...more] = missing
  if (first === undefined) return ''
  if (more.length > 0) return openText(locale, 'numbers', { n: missing.length })
  return [openText(locale, 'not_there', { number: first.number }), rowsWait(first, locale)].join(
    ' ',
  )
}
export const rowsWait = ({ rows: n }: MissingWaited, locale: CellContext['locale']): string =>
  openText(locale, n === 1 ? 'row_waits' : 'rows_wait', { n })

/** Nothing can be written into the record any more: there is no cell to go to. */
const GONE: ReadonlySet<RefusalCode> = new Set(['record_gone', 'forbidden'])
/** The same once more may go through. */
const AGAIN: ReadonlySet<RefusalCode> = new Set(['server_error', 'ground_left', 'lookup_closed'])

/** Of a new row: what the server had against it may be over. */
const ROW_AGAIN: ReadonlySet<RefusalCode> = new Set([
  ...(['forbidden', 'program_error', 'server_error', 'place_renamed'] as const),
])

/** `seek`: somebody may have opened a record with that number since. */
export type Remedy = 'gone' | 'again' | 'asked' | 'empty' | 'seek' | 'cell'
export function remedyOf(writes: CellWrites, at: ProblemCell): Remedy {
  const { trouble } = at.cell
  if (trouble?.asks !== undefined) return 'asked'
  if (misfits(writes, at).length > 0) return 'empty'
  if (at.cell.notFound !== undefined) return 'seek'
  if (at.cell.isOfRow === true)
    return trouble !== null && ROW_AGAIN.has(trouble.code) ? 'again' : 'cell'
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

/**
 * Those of them that the card does not show, by the columns of the table before which it stands: nothing is emptied that
 * the person does not see, and there they do. Empty: nothing of the kind, or the table has no column for one.
 */
function misfitsInTable(
  writes: CellWrites,
  { column, cell: { trouble } }: ProblemCell,
): readonly GridColumn[] {
  const table = trouble?.code === 'link_mismatch' ? tableCellsOf(writes) : undefined
  const hasField =
    (field: string) =>
    ({ write }: GridColumn): boolean =>
      write?.field === field
  const others = [...new Set((trouble?.fields ?? []).map(({ path }) => path))].filter(
    (path) => path !== column?.write?.field && !writes.columns.some(hasField(path)),
  )
  return others.flatMap((path) => table?.columns.find(hasField(path)) ?? [])
}

const UNKNOWN: GridColumn = { path: '', label: {}, name: {}, type: 'text' }

/** `now`: a sentence can take it in; `said`: some of it is only words about it. */
type Standing =
  | { readonly how: 'unknown' | 'empty' | 'closed' | 'list' }
  | { readonly how: 'now' | 'said'; readonly value: string }

function standingAt(writes: CellWrites, context: CellContext, at: ProblemCell): Standing {
  const { record, column } = at
  const value = column === undefined ? undefined : writes.standsIn(record, column)
  if (column === undefined || value === undefined) return { how: 'unknown' }
  if (value === null) return { how: 'empty' }
  const row = writes.known(record)
  if (row === null) return { how: 'now', value }
  const view = cellView(row, column, context)
  if (view.kind === 'closed') return { how: 'closed' }
  // Both stay (`ownLinkEdit`), and nobody finds in a long list what is another one.
  if (at.cell.isChange === true) return { how: 'list' }
  return { how: isPlain(view, context) ? 'now' : 'said', value }
}

function clashText(writes: CellWrites, context: CellContext, at: ProblemCell): string {
  const { locale } = context
  const { cell } = at
  // Of two that go together only the other one may have been changed.
  if (cell.trouble?.asks === 'beside' || cell.isAsBefore === true)
    return cellsText(locale, 'beside')
  if (cell.trouble?.asks === 'text') {
    const parts = (cell.trouble.fields ?? []).flatMap(({ left = [] }) => left)
    return cellsText(locale, 'text_leaves', { parts: parts.join(', ') })
  }
  if (cell.trouble?.asks === 'again') return cellsText(locale, 'again')
  const theirs = standingAt(writes, context, at)
  return cellsText(locale, `theirs_${theirs.how}`, 'value' in theirs ? { value: theirs.value } : {})
}

/** "Spool: SP-01 …": which cell does not fit, by name, and the question whether it is to be emptied. */
function misfitText(
  writes: CellWrites,
  context: CellContext,
  at: ProblemCell,
  others: readonly GridColumn[],
): string {
  const { locale } = context
  const { column = UNKNOWN } = at
  const other = others.map((one) => columnName(one, context)).join(context.t('list_separator'))
  const [only, ...more] = others
  const stands = more.length > 0 ? null : standingAt(writes, context, { ...at, column: only })
  const said = { other, ground: columnName(column, context) }
  return stands?.how === 'now'
    ? cellsText(locale, 'mismatch_named', { ...said, value: stands.value })
    : cellsText(locale, 'mismatch_unnamed', said)
}

/** "Root, Welder 1 → Cap, Welder 1"; where both read the same in the language of the person, in one where they do not. */
function placeText(
  { heading = {}, renamedTo: now = {} }: DrawnCell,
  { locale }: CellContext,
): string {
  const other = Object.keys(now).find(
    (one) => heading[one] !== undefined && heading[one] !== now[one],
  )
  if (other === undefined)
    return cellsText(locale, 'place_unsure', { now: labelText(now, locale, '') })
  const [was, is] = [heading, now].map((name) => labelText(name, locale, ''))
  const names = was === is ? { was: heading[other], now: now[other] } : { was, now: is }
  return cellsText(locale, 'place_renamed', { was: names.was ?? '', now: names.now ?? '' })
}

export function reasonOf(writes: CellWrites, context: CellContext, at: ProblemCell): Refusal {
  const { cell } = at
  const { locale } = context
  if (cell.trouble?.code !== 'place_renamed') {
    const said = saidOf(writes, context, at)
    // Wrong as well, and to be typed anew: that is done in the cell as it is called now.
    return cell.renamedTo === undefined
      ? said
      : { ...said, text: `${placeText(cell, context)} ${said.text}` }
  }
  const isWith = cell.renamedTo === undefined
  const other = cell.isUnread === true ? 'place_unread' : 'place_with'
  const text = isWith ? cellsText(locale, other) : placeText(cell, context)
  const isUnsure = cell.isUnsure === true || cell.isOfRow === true
  return {
    text: isUnsure ? `${text} ${cellsText(locale, 'place_row_unsure')}` : text,
    example: null,
  }
}

function saidOf(writes: CellWrites, context: CellContext, at: ProblemCell): Refusal {
  const { column = UNKNOWN, cell } = at
  const { trouble } = cell
  const isShared = trouble?.asks === 'shares'
  if (trouble?.asks !== undefined && !isShared)
    return { text: clashText(writes, context, at), example: null }
  // Whoever leaves the row now is not to think that there is no such record.
  const isUnsure =
    cell.isOfRow === true &&
    trouble?.code === 'server_error' &&
    writes.seen().newRows.some(({ record, isSent }) => record === at.record && isSent)
  if (isUnsure) return { text: cellsText(context.locale, 'row_unsure'), example: null }
  if (cell.notFound?.isStill === false)
    return {
      text: openText(context.locale, 'moved', { ground: writes.groundOf(column) }),
      example: null,
    }
  const others = misfits(writes, at)
  const key = trouble?.code === 'key_taken' ? (trouble.holder?.key ?? null) : null
  if (key !== null) return { text: cellsText(context.locale, 'taken_by', { key }), example: null }
  if (others.length > 0) return { text: misfitText(writes, context, at, others), example: null }
  const hidden = misfitsInTable(writes, at)
  if (hidden.length > 0) {
    const other = hidden.map((one) => columnName(one, context)).join(context.t('list_separator'))
    const said = { other, ground: columnName(column, context) }
    return { text: cellsText(context.locale, 'mismatch_in_table', said), example: null }
  }
  return refusalText(trouble?.code ?? 'program_error', {
    ...{ locale: context.locale, rule: ruleOf(column, context) },
    ...{ target: columnName(column, context), ground: writes.groundOf(column) },
  })
}

/** What the two buttons of a question say. */
export function answersOf(
  writes: CellWrites,
  context: CellContext,
  at: ProblemCell,
): { readonly theirs: string; readonly mine: string } {
  const { locale } = context
  const { column, cell } = at
  if (cell.trouble?.asks === 'place')
    return { theirs: cellsText(locale, 'place_drop'), mine: cellsText(locale, 'place_save') }
  if (cell.trouble?.asks === 'shares')
    return { theirs: cellsText(locale, 'drop'), mine: cellsText(locale, 'share_it') }
  if (cell.trouble?.asks === 'text')
    return { theirs: cellsText(locale, 'text_stays'), mine: cellsText(locale, 'text_goes') }
  const now = cell.trouble?.asks === 'cell' ? standingAt(writes, context, at) : null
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
      now?.how === 'now'
        ? cellsText(locale, 'keep_theirs', { value: now.value })
        : cellsText(locale, now?.how === 'empty' ? 'keep_empty' : 'keep_as_is'),
    mine:
      mine === null || mine === ''
        ? cellsText(locale, 'write_empty')
        : cellsText(locale, 'write_mine', { value: mine }),
  }
}
