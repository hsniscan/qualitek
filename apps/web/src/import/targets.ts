import type { TableColumn } from '../api/views-client.ts'
import { targetsOf } from '../grid/paste/targets.ts'
import { written, type PasteTarget } from '../grid/paste/headings.ts'
import type { CellSpot } from '../grid/write/cell-spot.ts'
import type { Label } from '../grid/write/cell-rule.ts'
import type { ImportEntry, ImportTable } from './entry.ts'

// Where the columns of a file may go (decision 0034 §6): the columns of the table and what the entry fills besides, as
// far as the server tells this person of them. The headings of the entry are further names of a column.

export interface ImportTarget extends PasteTarget {
  /** Where a request writes it; null: it only says which record is meant. */
  readonly spot: CellSpot | null
  /** Of a place: what it is called now, which the server compares (`place_renamed`). */
  readonly heading: Label | null
  readonly only: 'create' | 'update' | null
  /** It says whose the record is. */
  readonly isOwner: boolean
  /** Of some companies everybody sees it: which ones the list of them says. */
  readonly isShared: boolean
  /** Its names in the entry: they do not say under which heading of the table it stands. */
  readonly entryNames: ReadonlySet<string>
  /** What stands over it in the table, in every way it is written. */
  readonly uppers: ReadonlySet<string>
  /** `name` without those of the entry. */
  readonly ownName: Label
  /** Fields a yes is given to all at once, this one among them; left out: it is asked about by itself. */
  readonly together?: readonly string[]
}

function spotOf({ write }: TableColumn): CellSpot | null {
  if (write === undefined) return null
  const { field, item, slot, link, many } = write
  return {
    field,
    ...(item === undefined ? {} : { item }),
    ...(slot === undefined ? {} : { slot }),
    ...(link === undefined ? {} : { link }),
    ...(many === undefined ? {} : { many }),
  }
}

function uppersOf({ label, name, top }: TableColumn): ReadonlySet<string> {
  const said = [top?.label, top?.short].flatMap((one) => Object.values(one ?? {}))
  // By itself a column is called by both: "RT, Report no".
  const inNames = Object.entries(name).flatMap(([locale, whole]) => {
    const end = `, ${(label as Label)[locale] ?? ''}`
    return whole.length > end.length && whole.endsWith(end) ? [whole.slice(0, -end.length)] : []
  })
  return new Set([...said, ...inNames].map(written))
}

/** What only a file fills in is a column like any other here, and in no other place of the table. */
function uploaded(column: TableColumn): TableColumn {
  const { load } = column
  if (load === undefined || column.write !== undefined) return column
  const own = Object.entries(column).filter(([name]) => name !== 'later' && name !== 'load')
  return { ...(Object.fromEntries(own) as TableColumn), write: { ...load, required: false } }
}

/** A number the program gives: where the entry finds its records by it, a file brings it, for a new one alone. */
function numbered(column: TableColumn, { isNumbered, match }: ImportEntry): TableColumn {
  const { path, type } = column
  if (!isNumbered || type !== 'sequence' || !match.includes(path)) return column
  return { ...column, type: 'text', write: { field: path, only: 'create', required: true } }
}

export function importTargets(
  { columns, others = [], lists }: ImportTable,
  entry: ImportEntry,
): readonly ImportTarget[] {
  const shown = new Set(columns.map(({ path }) => path))
  const all = [...columns, ...others.filter(({ path }) => !shown.has(path))]
    .map(uploaded)
    .map((column) => numbered(column, entry))
  const headings = Map.groupBy(Object.entries(entry.columns), ([, path]) => path)
  return targetsOf({ columns: all, lists: { ...lists } }).map((target, at) => {
    const column = all[at] as TableColumn
    const own = headings.get(target.path) ?? []
    const known = own.map(([text], i) => [`file_${String(i)}`, text])
    return {
      ...target,
      name: { ...target.name, ...(Object.fromEntries(known) as Label) },
      spot: spotOf(column),
      heading: column.write?.slot === undefined ? null : column.name,
      only: column.write?.only ?? null,
      isOwner: column.write?.owner === true,
      isShared: column.write?.owner === true && column.write.shares === true,
      entryNames: new Set(own.map(([text]) => written(text))),
      uppers: uppersOf(column),
      ownName: column.name,
      ...(column.together === undefined ? {} : { together: column.together }),
    }
  })
}
