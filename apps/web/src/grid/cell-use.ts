import { isClosed } from './cell-value.ts'
import type { PlacedColumn } from './layout.ts'
import type { GridColumn, GridRow } from './types.ts'

// Whether somebody can type into a cell (decision 0024, section 6). The screen decides nothing: the
// column says whether this person writes it at all, and the row which of its fields. Both must say yes.

export type CellUse =
  | 'open'
  /** This person does not write it. */
  | 'locked'
  /** Nobody does: it is filled in by a part of the program that does not work yet. */
  | 'later'
  | 'uploads'
  /** This person may, but not here: several columns are drawn as one. */
  | 'not_yet'
  /** They may, on the card of the record: there are more links than a cell can take. */
  | 'in_record'
  /** They may, but nowhere yet: its links say something themselves. */
  | 'apart'

/** What there is an editor for (write/CellEditor.tsx). */
const TYPED: ReadonlySet<string> = new Set([
  ...['text', 'long_text', 'number', 'range', 'date', 'boolean', 'choice'],
  ...['link', 'party', 'user'],
])
/** More links than this are not changed in a cell but on the card of the record (decision 0024, section 2). */
export const MOST_LINKS = 20

type Links = {
  readonly items?: readonly unknown[]
  readonly hasHidden?: boolean
  readonly hiddenSlots?: readonly number[]
}
/** What stands in a cell with links; of a field in a group nothing is said here. */
function linksOf({ values }: GridRow, { write }: GridColumn): Links {
  const value = write?.link === true ? values[write.field] : null
  return typeof value === 'object' && value !== null ? value : {}
}

/** There is a record in it that this person does not see: what they typed would take its place unseen. */
function hidesOne(record: GridRow, column: GridColumn): boolean {
  const { hasHidden = false, hiddenSlots = [] } = linksOf(record, column)
  const { slot, many } = column.write ?? {}
  return slot === undefined ? hasHidden && many !== true : hiddenSlots.includes(slot)
}

/** How many links stand in a cell with too many of them; null: it takes them. */
export function tooMany(record: GridRow, column: GridColumn): number | null {
  const count = column.write?.many === true ? (linksOf(record, column).items?.length ?? 0) : 0
  return count > MOST_LINKS ? count : null
}

/** Of what was typed there and is not saved the count says nothing: it may have been typed when there were more. */
const isOfRecord = (record: GridRow, column: GridColumn): boolean =>
  tooMany(record, column) !== null || record.inRecord?.includes(column.write?.field ?? '') === true

/** Rows with the same rights share one list: looked up, not gone through for every cell. */
const kept = new WeakMap<readonly string[], ReadonlySet<string>>()
function mayWrite({ can }: GridRow, field: string): boolean {
  if (can === undefined) return false
  const { writable } = can
  const found = kept.get(writable) ?? new Set(writable)
  kept.set(writable, found)
  return found.has(field)
}

/** Undefined: the row is still on its way; as far as the column can say. */
export function columnUse(record: GridRow | undefined, column: GridColumn): CellUse {
  const { write, later, type } = column
  if (write === undefined)
    return later === undefined ? 'locked' : later === 'uploads' ? 'uploads' : 'later'
  if (write.only === (record?.isNew === 'draft' ? 'update' : 'create')) return 'locked'
  const isLocked = (row: GridRow): boolean =>
    isClosed(row, column) || !mayWrite(row, write.field) || hidesOne(row, column)
  if (record !== undefined && isLocked(record)) return 'locked'
  if (write.through === true) return 'apart'
  if (record !== undefined && isOfRecord(record, column)) return 'in_record'
  return TYPED.has(type) ? 'open' : 'not_yet'
}

/** Several columns in one, on a narrow screen: which of them is meant, a cell cannot say. */
export function cellUse(record: GridRow | undefined, { parts }: PlacedColumn): CellUse {
  const [column, ...others] = parts
  if (column === undefined) return 'locked'
  return others.length === 0 ? columnUse(record, column) : 'not_yet'
}

/** Who writes nothing in the table is shown no difference: grey everywhere would say nothing. */
export const isWritten = (columns: readonly GridColumn[]): boolean =>
  columns.some(({ write }) => write !== undefined && write.only !== 'create')
