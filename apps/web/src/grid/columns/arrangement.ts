import { arrangedBlocks, isFrozen, type ColumnBlock } from '@qualitek/engine/arrange'
import type { GridColumn } from '../types.ts'

export { arrangedBlocks }

// What a person has arranged of a table on their own screen (decision 0021, section 2): which columns
// are hidden, their order, which groups are open and low rows. The table itself, whom it is shown to
// and what is in it stay as the definition has them. Columns come and go after somebody arranged them:
// a name that is no column any more says nothing, and a new column stands where the definition has it.

export interface Arrangement {
  /** Paths of columns. */
  readonly hidden: readonly string[]
  /** The paths of all columns that can be moved; empty: in the order of the definition. */
  readonly order: readonly string[]
  /** Ids of upper headings whose group stands open, though it opens folded. */
  readonly open: readonly string[]
  /** Low rows. */
  readonly dense: boolean
}

export const AS_DEFINED: Arrangement = { hidden: [], order: [], open: [], dense: false }

const pathOf = ({ path }: GridColumn): string => path

/** The columns of the table as this person has it. The frozen ones are neither moved nor hidden. */
export function arrangedColumns(
  columns: readonly GridColumn[],
  arrangement: Arrangement,
): readonly GridColumn[] {
  const hidden = new Set(arrangement.hidden)
  const rest = arrangedBlocks(columns, arrangement).flatMap((block) => block.columns)
  const all = [...columns.filter(isFrozen), ...rest]
  const shown = all.filter((column) => isFrozen(column) || !hidden.has(column.path))
  // Those that were left have gone from the definition since: a table without a column says nothing.
  return shown.length === 0 ? all : shown
}

export const frozenColumns = (columns: readonly GridColumn[]): readonly GridColumn[] =>
  columns.filter(isFrozen)

export function hiddenColumns(
  columns: readonly GridColumn[],
  arrangement: Arrangement,
): readonly GridColumn[] {
  const shown = new Set(arrangedColumns(columns, arrangement))
  return columns.filter((column) => !shown.has(column))
}

/** Nothing changes when no column would be left. */
export function withShown(
  columns: readonly GridColumn[],
  arrangement: Arrangement,
  changed: readonly GridColumn[],
  isShown: boolean,
): Arrangement {
  const paths = new Set(changed.map(pathOf))
  const kept = arrangement.hidden.filter((path) => !paths.has(path))
  const hidden = new Set(isShown ? kept : [...kept, ...paths])
  const gone = columns.filter((column) => !isFrozen(column) && hidden.has(column.path))
  return gone.length === columns.length ? arrangement : { ...arrangement, hidden: gone.map(pathOf) }
}

function swapped<T>(items: readonly T[], at: number, way: 1 | -1): readonly T[] {
  const [one, other] = [items[at], items[at + way]]
  if (one === undefined || other === undefined) return items
  return items.with(at, other).with(at + way, one)
}

/** In the order of the definition nothing is kept, so a later change of that order is seen. */
function withOrder(
  columns: readonly GridColumn[],
  arrangement: Arrangement,
  blocks: readonly ColumnBlock<GridColumn>[],
): Arrangement {
  const order = blocks.flatMap((block) => block.columns.map(pathOf))
  const defined = columns.filter((column) => !isFrozen(column)).map(pathOf)
  return { ...arrangement, order: order.every((path, at) => path === defined[at]) ? [] : order }
}

/** One place towards the front or the end: a block among the blocks, a column inside its own block. */
export function moved(
  columns: readonly GridColumn[],
  arrangement: Arrangement,
  { block, column }: { readonly block: string; readonly column?: string },
  way: 1 | -1,
): Arrangement {
  const blocks = arrangedBlocks(columns, arrangement)
  const at = blocks.findIndex(({ id }) => id === block)
  const found = blocks[at]
  if (found === undefined) return arrangement
  if (column === undefined) return withOrder(columns, arrangement, swapped(blocks, at, way))
  const inside = found.columns.findIndex(({ path }) => path === column)
  if (inside === -1) return arrangement
  const next = { ...found, columns: swapped(found.columns, inside, way) }
  return withOrder(columns, arrangement, blocks.with(at, next))
}

export const withGroup = (arrangement: Arrangement, group: string): Arrangement => {
  const { open } = arrangement
  const next = open.includes(group) ? open.filter((id) => id !== group) : [...open, group]
  return { ...arrangement, open: next }
}
