import type { CellSpot } from './cell-spot.ts'
import { spotKey } from './cell-spot.ts'
import type { CellWrites } from './cell-writes.ts'
import { isOfCard, pageOf } from './view-id.ts'
import type { WriteStore } from './write-store.ts'

// Which cells were made for the views of a store (decision 0032, 7c, "Yazışla birlikte"). A value may be hidden from the
// cards while something typed into it waits or is listed, and the table need not have a column for it: what it is called,
// what stands there and how that is written is then known only by the cells it was typed with. Of this page only: after
// it was loaded again the write still has its name and its text (keeper.ts).

interface Made {
  /** As the view is drawn now. */
  readonly last: CellWrites
  /** Of a card also those of values it does not show any more. */
  readonly bySpot: ReadonlyMap<string, CellWrites>
}
const MADE = new WeakMap<WriteStore, Map<string, Made>>()

export function remember(writes: CellWrites, spots: readonly string[]): void {
  const { store, view } = writes
  const all = MADE.get(store) ?? new Map<string, Made>()
  const before = isOfCard(view.id) ? [...(all.get(view.id)?.bySpot ?? [])] : []
  const own = spots.map((key) => [key, writes] as const)
  all.set(view.id, { last: writes, bySpot: new Map([...before, ...own]) })
  MADE.set(store, all)
}

/** With which a value was typed on a card; undefined: not since the page is there, or it was no card. */
export const cardCellsAt = (
  store: WriteStore,
  view: string,
  spot: CellSpot,
): CellWrites | undefined =>
  isOfCard(view) ? MADE.get(store)?.get(view)?.bySpot.get(spotKey(spot)) : undefined

/** Of the table the card stands before, where it is one of the same records. */
export function tableCellsOf({ store, view }: CellWrites): CellWrites | undefined {
  if (!isOfCard(view.id)) return undefined
  const table = MADE.get(store)?.get(pageOf(view.id))?.last
  return table?.view.type === view.type ? table : undefined
}
