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
  /** This person may, but not here yet: a record is chosen for it, not typed. */
  | 'not_yet'

/** What there is an editor for (write/CellEditor.tsx). */
const TYPED: ReadonlySet<string> = new Set([
  ...['text', 'long_text', 'number', 'range', 'date', 'boolean', 'choice'],
])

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
  if (write === undefined) return later === undefined ? 'locked' : 'later'
  if (write.only === 'create') return 'locked'
  if (record !== undefined && (isClosed(record, column) || !mayWrite(record, write.field)))
    return 'locked'
  return write.link !== true && TYPED.has(type) ? 'open' : 'not_yet'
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
