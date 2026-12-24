// A list that is being written in (decision 0024, section 4): saving a cell never moves a row, and a row
// that leaves the filter by what was written into it does not make the next page skip another. Plain
// functions; steady-pages.ts asks with them.

interface Row {
  readonly id: string
}

/** Rows the server gives at a time. */
export const MOST_ROWS = 200

const NOT_THERE = -1

/**
 * Of an answer the rows that come after those in the table. `beside`: rows of the table that stand where they
 * stood; `known`: all of them. Null: none of the first is in the answer, so that rows may be missing between
 * the table and it. `isTop`: it begins with the first row of the list, and nothing can be.
 */
export function goesOnAfter<R extends Row>(
  rows: readonly R[],
  beside: ReadonlySet<string>,
  known: ReadonlySet<string>,
  isTop: boolean,
): readonly R[] | null {
  const from = isTop ? 0 : rows.findIndex(({ id }) => beside.has(id))
  return from === NOT_THERE ? null : rows.slice(from).filter(({ id }) => !known.has(id))
}

/**
 * Of an answer the `size` rows right before those in the table, `beside` and `known` as above. Null: they are
 * not all in it.
 */
export function endsBefore<R extends Row>(
  rows: readonly R[],
  beside: ReadonlySet<string>,
  known: ReadonlySet<string>,
  size: number,
): readonly R[] | null {
  const end = rows.findIndex(({ id }) => beside.has(id))
  if (end === NOT_THERE) return null
  const before = rows.slice(0, end).filter(({ id }) => !known.has(id))
  return before.length < size ? null : before.slice(-size)
}

/**
 * Rows that were read again while something is being written: each where it stands, with its new values.
 * `isMoved`: the list has other rows now, or another order; the table says so and waits to be asked.
 */
export function inPlace<R extends Row>(
  shown: readonly R[],
  read: readonly R[],
): { readonly rows: readonly R[]; readonly isMoved: boolean } {
  const byId = new Map(read.map((row) => [row.id, row]))
  return {
    rows: shown.map((row) => byId.get(row.id) ?? row),
    isMoved: shown.length !== read.length || shown.some(({ id }, at) => read[at]?.id !== id),
  }
}

/**
 * The same for a page of a longer list. `written`: records this person has changed; that those have left, or
 * stand elsewhere, is no news to them. `most`: how many rows the answer may have before the first of the page.
 */
export function renewed<R extends Row>(
  shown: readonly R[],
  read: readonly R[],
  written: ReadonlySet<string>,
  most: number,
): { readonly rows: readonly R[]; readonly isMoved: boolean } {
  const ofOthers = (rows: readonly R[]): readonly R[] => rows.filter(({ id }) => !written.has(id))
  const [kept, now] = [ofOthers(shown), ofOthers(read)]
  const from = now.findIndex(({ id }) => id === kept[0]?.id)
  const same = from === -1 ? [] : now.slice(from, from + kept.length)
  return {
    rows: inPlace(shown, read).rows,
    isMoved: from > most || inPlace(kept, same).isMoved,
  }
}
