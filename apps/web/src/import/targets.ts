import type { TableColumn } from '../api/views-client.ts'
import { targetsOf } from '../grid/paste/targets.ts'
import type { PasteTarget } from '../grid/paste/headings.ts'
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

export function importTargets(
  { columns, others = [], lists }: ImportTable,
  entry: ImportEntry,
): readonly ImportTarget[] {
  const shown = new Set(columns.map(({ path }) => path))
  const all = [...columns, ...others.filter(({ path }) => !shown.has(path))]
  const headings = Map.groupBy(Object.entries(entry.columns), ([, path]) => path)
  return targetsOf({ columns: all, lists: { ...lists } }).map((target, at) => {
    const column = all[at] as TableColumn
    const known = (headings.get(target.path) ?? []).map(([text], i) => [`file_${String(i)}`, text])
    return {
      ...target,
      name: { ...target.name, ...(Object.fromEntries(known) as Label) },
      spot: spotOf(column),
      heading: column.write?.slot === undefined ? null : column.name,
      only: column.write?.only ?? null,
      isOwner: column.write?.owner === true,
    }
  })
}
