/** The columns of a table in another order, in which no heading breaks in two (decision 0021 §2, decision 0031, 6b-6). */

/** Text per language. */
export type Label = Readonly<Record<string, string>>

/** What the order of a table asks of a column. */
export interface Arrangeable {
  readonly path: string
  /** The heading over this column and its neighbours of the same id. */
  readonly top?: { readonly id: string; readonly label: Label } | null | undefined
  /** Stays at the left: it is neither moved nor hidden. */
  readonly frozen?: boolean | undefined
  /** Added to a group in the project: where no order names it, it is the last under its heading (6b-5). */
  readonly comesLast?: boolean | undefined
}

/** What is moved as one: a column, or the neighbours under one upper heading, which must not break. */
export interface ColumnBlock<C extends Arrangeable> {
  /** The path of the first of its columns, wherever that stands in it now. */
  readonly id: string
  /** Null: a column that stands by itself. */
  readonly group: Label | null
  readonly columns: readonly C[]
}

export const isFrozen = ({ frozen }: Arrangeable): boolean => frozen === true

/** Neighbours with the same upper heading, in the order they are given in. */
export function blocksOf<C extends Arrangeable>(columns: readonly C[]): readonly ColumnBlock<C>[] {
  const blocks: ColumnBlock<C>[] = []
  let before: string | undefined
  for (const column of columns.filter((one) => !isFrozen(one))) {
    const { top, path } = column
    const last = blocks.at(-1)
    if (top != null && last !== undefined && before === top.id) {
      blocks[blocks.length - 1] = { ...last, columns: [...last.columns, column] }
    } else {
      blocks.push({ id: path, group: top?.label ?? null, columns: [column] })
    }
    before = top?.id
  }
  return blocks
}

/**
 * Those with a place by it; each of the others after the one it follows among the items. `indexOf`: where else it goes
 * in what stands already, in which everything before it among the items is.
 */
export function inOrder<T>(
  items: readonly T[],
  placeOf: (item: T) => number | undefined,
  indexOf: (all: readonly T[], item: T, at: number) => number = (all, _, at) => {
    const before = items[at - 1]
    return before === undefined ? 0 : all.indexOf(before) + 1
  },
): readonly T[] {
  const placed = items
    .filter((item) => placeOf(item) !== undefined)
    .toSorted((a, b) => (placeOf(a) ?? 0) - (placeOf(b) ?? 0))
  return items.reduce(
    (all, item, at) =>
      placeOf(item) === undefined ? all.toSpliced(indexOf(all, item, at), 0, item) : all,
    placed,
  )
}

/** The place of each path in an order; undefined: the order does not name it. */
export function placesIn(order: readonly string[]): (column: Arrangeable) => number | undefined {
  const places = new Map(order.map((path, at) => [path, at]))
  return ({ path }) => places.get(path)
}

/** The columns under one heading, of the shared order and of a person's own. */
export const underHeading = <C extends Arrangeable>(
  columns: readonly C[],
  placeOf: (column: Arrangeable) => number | undefined,
): readonly C[] =>
  inOrder(columns, placeOf, (all, column, at) => {
    const before = columns[at - 1]
    if (column.comesLast === true) return all.length
    return before === undefined ? 0 : all.indexOf(before) + 1
  })

/** Everything that can be moved and hidden, in the order asked for; empty: as the columns are given. */
export function arrangedBlocks<C extends Arrangeable>(
  columns: readonly C[],
  { order }: { readonly order: readonly string[] },
): readonly ColumnBlock<C>[] {
  const placeOf = placesIn(order)
  const blocks = blocksOf(columns).map((block) => ({
    ...block,
    columns: underHeading(block.columns, placeOf),
  }))
  return inOrder(blocks, (block) => {
    const known = block.columns.flatMap((column) => placeOf(column) ?? [])
    return known.length === 0 ? undefined : Math.min(...known)
  })
}
