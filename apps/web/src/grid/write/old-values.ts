import { columnUse } from '../cell-use.ts'
import type { GridColumn, GridRow } from '../types.ts'
import type { PastCell, RestoreUse } from '../writing.ts'
import { isNamed, type ChosenName } from './cell-names.ts'
import type { CellRule } from './cell-rule.ts'
import { plainOf, valueAt, type CellSpot } from './cell-spot.ts'
import type { CellValue } from './read-cell.ts'
import type { DrawnCell } from './writes-seen.ts'

// A value that stood in a cell and is to stand there again (decision 0029, section 5): whether it can be written, and
// what of it is. It is written like any other; nothing here sends anything.

const own = (value: unknown, name: string): unknown =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[name] : undefined

/** There was something, and which it was is not said; or it is there no more. */
const isUnsaid = (value: unknown): boolean =>
  ['other', 'unshown', 'deleted'].some((mark) => own(value, mark) === true)

/** What the history calls a record, a company or a person; null: it does not. */
function chosenIn(value: unknown): ChosenName | null {
  const id = own(value, 'id')
  const name = own(value, 'key') ?? own(value, 'name')
  return typeof id === 'string' && typeof name === 'string' ? { id, name } : null
}

/** As it is written; undefined: it cannot be, for the history does not say what it was. */
export function oldValue(
  value: unknown,
  column: GridColumn,
  { options = [] }: Pick<CellRule, 'options'>,
): CellValue | ChosenName | null | undefined {
  if (value === null || value === undefined) return null
  if (isUnsaid(value)) return undefined
  if (isNamed(column)) return chosenIn(value) ?? undefined
  if (column.type !== 'choice') return value as CellValue
  const ids = [value].flat()
  const isKnown = ids.every((id) => options.some((option) => option.id === id))
  return isKnown ? (value as CellValue) : undefined
}

/**
 * What stands there as the person has read it beside the old value: a row of the table may be older than that. Where
 * the history does not say it, it is what the row says.
 */
export const stoodThere = ({ now }: PastCell, row: GridRow, spot: CellSpot): string =>
  plainOf(isUnsaid(now) ? valueAt(row.values, spot) : now)

export interface RestoreAt {
  readonly past: PastCell
  readonly column: GridColumn
  readonly spot: CellSpot
  readonly rule: CellRule
  /** As it is known now. */
  readonly row: GridRow
  /** What waits in the cell. */
  readonly drawn: DrawnCell | undefined
  /** Something there is being undone. */
  readonly isUndoing: boolean
}

export function restoreUse(at: RestoreAt): RestoreUse | null {
  const { past, column, spot, rule, row, drawn, isUndoing } = at
  // The number of a record is not changed in passing, and of several links the others are not told.
  if (spot.key === true || (spot.link === true && spot.many === true)) return null
  if (columnUse(row, column) !== 'open') return null
  const old = oldValue(past.old, column, rule)
  if (old === undefined || (old === null && rule.required)) return null
  if (plainOf(past.old) === stoodThere(past, row, spot)) return null
  // On its way: it will be in the history in a moment.
  if (isUndoing || drawn?.state === 'saving') return null
  // What was typed there and is not saved must not go unseen.
  return drawn === undefined ? 'open' : 'held'
}
