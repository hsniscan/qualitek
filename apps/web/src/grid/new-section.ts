import { newName, rowName } from './row-name.ts'
import type { ListSeen, RowsSeen } from './row-store.ts'
import type { GridRow } from './types.ts'

// The rows that are typed under a list (decision 0024, section 5) and the list as one table: a new row stands at the
// number of the rows of the list and its own place. That number changes while the list is read and others add to it;
// so a new row is known by its name (row-name.ts) and never by where it stands.

/**
 * A browser draws nothing taller than some million pixels. The end of so long a list cannot be reached while there are
 * new rows; they themselves always can.
 */
const MOST_LISTED = 250_000

export function withNewRows(inList: ListSeen, newRows: readonly GridRow[]): RowsSeen {
  if (newRows.length === 0) return { ...inList, inList, newRows, listed: inList.total }
  const listed = Math.min(inList.total, MOST_LISTED)
  const places = new Map(newRows.map((row, at) => [rowName(row), listed + at]))
  return {
    ...inList,
    ...{ inList, newRows, listed, total: listed + newRows.length },
    rowAt: (row) => (row < listed ? inList.rowAt(row) : newRows[row - listed]),
    placeOf: (name) => {
      const place = places.get(name)
      if (place !== undefined) return place
      const inside = inList.placeOf(name)
      // By its record alone, as a list of problems has it.
      if (inside === null) return places.get(newName(name)) ?? null
      return inside < listed ? inside : null
    },
  }
}
