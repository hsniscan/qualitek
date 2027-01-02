import type { TableView } from '../api/views-client.ts'
import { arrangedColumns, type Arrangement } from '../grid/columns/arrangement.ts'
import { foldedGroups } from '../grid/layout.ts'
import { canTake } from '../grid/paste/headings.ts'
import type { ImportEntry } from '../import/entry.ts'
import { importTargets } from '../import/targets.ts'
import type { SheetColumn } from './sheet.ts'

/** `seen`: the columns on the screen of this person; `all`: of the table. */
export type ColumnChoice = 'seen' | 'all'

/** The path is the whole name of a column here: of one the server does not give for a file nothing is said. */
export function columnsToExport(
  view: TableView,
  entry: ImportEntry | null,
  arrangement: Arrangement,
  choice: ColumnChoice,
): readonly SheetColumn[] {
  const { recordType, lists, imports } = view
  const given = new Set(view.exports?.columns)
  const others = (imports?.others ?? []).filter(
    ({ path }) => !view.columns.some((column) => column.path === path),
  )
  const all = [...view.columns, ...others].filter(({ path }) => given.has(path))
  const folded = foldedGroups(view.columns, new Set(arrangement.open))
  const seen = new Set(
    arrangedColumns(view.columns, arrangement)
      .filter(({ top, summary }) => summary !== false || !folded.has(top?.id ?? ''))
      .map(({ path }) => path),
  )
  const byPath = new Map(all.map((column) => [column.path, column]))
  const chosen = choice === 'all' ? all : [...seen].flatMap((path) => byPath.get(path) ?? [])
  // Without the whole number nobody could say which record a row is.
  const number = all
    .filter((column) => column.key === true && !chosen.includes(column))
    .toSorted((a, b) => (a.keyPlace ?? 0) - (b.keyPlace ?? 0))
  const table = { recordType, lists, columns: view.columns, others: imports?.others ?? [] }
  const read = new Set(
    entry === null
      ? given
      : importTargets(table, entry)
          .filter(canTake)
          .map(({ path }) => path),
  )
  return [...number, ...chosen].map((column) => ({ ...column, isRead: read.has(column.path) }))
}
