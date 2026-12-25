import { columnUse } from '../cell-use.ts'
import type { GridColumn, GridCreate, GridRow } from '../types.ts'

// Which fields stand on the page of a new row, and which of them are folded (decision 0024, section 10.7). What the
// definition says of the table decides it; no field and no type of record is known here.

export interface FieldGroup {
  /** The heading of the table over them; null: none. */
  readonly top: NonNullable<GridColumn['top']> | null
  readonly columns: readonly GridColumn[]
}
export interface RowFields {
  /** Seen at once: what the number is made of, what the record cannot do without, and what comes along. */
  readonly first: readonly GridColumn[]
  readonly more: readonly FieldGroup[]
}

/** `came`: the paths of what stood in the row before anybody typed into it. That is saved, and so it is seen. */
export function rowFields(
  columns: readonly GridColumn[],
  { carry, next, preset }: GridCreate,
  row: GridRow,
  came: ReadonlySet<string>,
): RowFields {
  const given = new Set(preset.map(({ path }) => path))
  const along = new Set([
    ...carry.flatMap(({ path, with: others = [] }) => [path, ...others]),
    ...(next === undefined ? [] : [next]),
    ...came,
  ])
  const all = columns.filter(
    (column) => columnUse(row, column) === 'open' || given.has(column.path),
  )
  const isFirst = ({ path, write }: GridColumn): boolean =>
    along.has(path) || write?.key === true || write?.required === true
  const more = all
    .filter((column) => !isFirst(column))
    .reduce<readonly FieldGroup[]>((groups, column) => {
      const id = column.top?.id
      const at = groups.findIndex(({ top }) => top?.id === id)
      return at === -1
        ? [...groups, { top: column.top ?? null, columns: [column] }]
        : groups.map((group, i) =>
            i === at ? { ...group, columns: [...group.columns, column] } : group,
          )
    }, [])
  // The number is read first, as in the table, where its parts stand still at the left.
  const isOfNumber = ({ path, write }: GridColumn): boolean => write?.key === true || path === next
  const first = all.filter(isFirst)
  return {
    first: [...first.filter(isOfNumber), ...first.filter((column) => !isOfNumber(column))],
    more,
  }
}
