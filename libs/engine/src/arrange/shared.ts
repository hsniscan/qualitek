/**
 * The order everybody finds a table in (decision 0031, "Ortak düzen nerede durur"). The arrangement names the columns
 * there were on the day it was saved. One that was added since stands to the right of what it was put beside; what was
 * taken away since keeps its place, so that nothing beside it moves and it finds its place again.
 */
import { blocksOf, inOrder, isFrozen, placesIn, underHeading } from './blocks.ts'
import type { Arrangeable, ColumnBlock } from './blocks.ts'

/** One entry of the lists a view is written with, from the left. */
export interface ListedEntry {
  /** One, or those of a group; none: it names what is not there. Of one that was taken away what is known of it. */
  readonly columns: readonly Arrangeable[]
  readonly isGone: boolean
  /** The index of the entry it was put to the right of, which is a smaller one; null: it is the first. */
  readonly after: number | null
}

/** A column that can be moved, or the place of one that was taken away. */
export interface Placed extends Arrangeable {
  readonly isGone: boolean
}
interface Item extends Placed {
  readonly entry: number
}

/** What is gone does not keep two apart that are neighbours under one heading by now. */
function withoutBreaks(items: readonly Item[]): readonly Item[] {
  return items.filter(({ isGone, top }, at) => {
    if (!isGone) return true
    const before = items.slice(0, at).findLast((one) => !one.isGone)?.top?.id
    const after = items.slice(at + 1).find((one) => !one.isGone)?.top?.id
    return before === undefined || before !== after || before === top?.id
  })
}

/** In the order asked for, which is not empty; without the frozen ones. */
export function sharedOrder(
  entries: readonly ListedEntry[],
  order: readonly string[],
): readonly Placed[] {
  const placeOf = placesIn(order)
  const items = withoutBreaks(
    entries.flatMap(({ columns, isGone }, entry) =>
      columns.filter((one) => !isFrozen(one)).map((one): Item => ({ ...one, isGone, entry })),
    ),
  )
  const blocks = blocksOf(items).map((block) => ({
    ...block,
    columns: underHeading(block.columns, placeOf),
  }))
  const entryOf = new Map(items.map(({ path, entry }) => [path, entry]))

  const placeOfBlock = ({ columns }: ColumnBlock<Item>): number | undefined => {
    const those = (isGone: boolean): readonly number[] =>
      columns.filter((one) => one.isGone === isGone).flatMap((one) => placeOf(one) ?? [])
    // where a column of it was that is gone says nothing while there are others
    const known = those(false).length > 0 ? those(false) : those(true)
    return known.length === 0 ? undefined : Math.min(...known)
  }
  const indexOf = (
    all: readonly ColumnBlock<Item>[],
    { id }: ColumnBlock<Item>,
    at: number,
  ): number => {
    const own = entryOf.get(id) ?? 0
    const before = blocks[at - 1]
    // another item of the same group
    if (before?.columns.some(({ entry }) => entry === own) === true) return all.indexOf(before) + 1
    let beside = entries[own]?.after ?? null
    while (beside !== null) {
      const entry = beside
      // of a group the last one on screen
      const last = all.findLastIndex(({ columns }) => columns.some((one) => one.entry === entry))
      if (last !== -1) return last + 1
      // beside a frozen one the part that scrolls begins
      if (entries[entry]?.columns.some(isFrozen) === true) return 0
      beside = entries[entry]?.after ?? null
    }
    return 0
  }
  return inOrder(blocks, placeOfBlock, indexOf).flatMap(({ columns }) => columns)
}
