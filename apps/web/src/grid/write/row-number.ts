import { spotKey, valueAt, type CellSpot } from './cell-spot.ts'
import { isApart } from './gone-cells.ts'
import { knownIn, type KnownRows } from './known-rows.ts'
import { isDraft } from './drafts.ts'
import { isAt, isLive, type Pending, type Queue, type RowNumber } from './pending.ts'

// Of a cell whose column is gone (gone-cells.ts) the list says which row it was typed in. The table is read again for
// that very reason, and until the page of the record is there nobody knows what it is called. So the cell keeps the
// number that is read in the row, for as long as it can be read there. Only the text of the number itself: what the
// records are called that it is linked to is not kept. Plain data and functions.

const textIn = (value: unknown): string | null =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : null

/** What stands in the number of the record now, on the screen; null: it is not known. */
function numberNow(
  queue: Queue,
  rows: KnownRows,
  { record, view }: Pending,
  spot: CellSpot,
): string | null {
  const key = spotKey(spot)
  const typedIn = (one: Pending | undefined): string | undefined =>
    one?.cells.find((cell) => isAt(cell, key))?.text
  const own = queue.filter((one) => one.record === record)
  const typed =
    typedIn(own.findLast((one) => isLive(one) && typedIn(one) !== undefined)) ??
    typedIn(own.find(isDraft))
  if (typed !== undefined) return typed
  const row = knownIn(rows, record, view)
  return row === undefined ? null : textIn(valueAt(row.values, spot))
}

const spotIn = (queue: Queue, one: Pending): CellSpot | null =>
  one.cells[0]?.row?.spot ??
  queue.find((other) => other.record === one.record && isDraft(other))?.draft?.number ??
  null

/** The same queue where nothing has changed. */
export function withRowNumbers(queue: Queue, rows: KnownRows): Queue {
  const next = queue.map((one) => {
    const spot = isApart(one) ? spotIn(queue, one) : null
    const text = spot === null ? null : numberNow(queue, rows, one, spot)
    if (spot === null || text === null || one.cells.every(({ row }) => row?.text === text))
      return one
    const row: RowNumber = { spot, text }
    return { ...one, cells: one.cells.map((cell) => ({ ...cell, row })) }
  })
  return next.some((one, at) => one !== queue[at]) ? next : queue
}
