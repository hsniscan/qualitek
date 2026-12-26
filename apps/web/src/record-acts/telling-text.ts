import type { TableView } from '../api/views-client.ts'
import { cellText, cellView, isPlain, type CellContext } from '../grid/cell-value.ts'
import type { GridRow } from '../grid/types.ts'
import { labelText } from '../ui/show.ts'
import { sentenceColumns } from './question-text.ts'

// What tells two deleted records of one number apart where their type has no sentence (decision 0023, NK-3 §3): what
// stands in the table behind the number, as it stands there. In the order of the table itself, and also what this
// person has hidden in it: that may be all in which the two differ.

type Column = TableView['columns'][number]
type OfTable = Pick<TableView, 'columns' | 'form'>

const MOST_SAID = 4
const PARTS = ' / '

/** Those behind the number; where it is the last one, or is no column, all that are no part of it. */
export function tellingColumns({ columns }: Pick<OfTable, 'columns'>): readonly Column[] {
  const behind = columns.slice(columns.findLastIndex(({ key }) => key === true) + 1)
  return behind.length > 0 ? behind : columns.filter(({ key }) => key !== true)
}

/** What is asked of a deleted record. */
export const columnsOfBin = (view: OfTable): readonly string[] =>
  view.form?.sentence == null ? tellingColumns(view).map(({ path }) => path) : sentenceColumns(view)

/** Of these the value alone does not say what it is, however it is written. */
const UNSAID: ReadonlySet<string> = new Set([
  ...['date', 'datetime', 'computed', 'boolean', 'table', 'file', 'photo'],
])
const BARE = /^[\d\s.,:/%+-]+$/

function saidOf(row: GridRow, column: Column, context: CellContext): string {
  const view = cellView(row, column, context)
  // Of what is closed to them nothing is said: the line is for what tells it apart.
  if (view.kind !== 'value' || !isPlain(view, context)) return ''
  const text = cellText(view, context) ?? ''
  if (row.key.split(PARTS).includes(text)) return ''
  if (!UNSAID.has(column.type) && !BARE.test(text)) return text
  return `${labelText(column.name, context.locale, '')} ${text}`.trim()
}

/** The first of them that are filled in; empty: the type has a sentence, or none is. */
export function tellingText(view: OfTable, row: GridRow, context: CellContext): string {
  if (view.form?.sentence != null) return ''
  const all = tellingColumns(view).map((column) => saidOf(row, column, context))
  return all
    .filter((text) => text !== '')
    .slice(0, MOST_SAID)
    .join(context.t('list_separator'))
}
