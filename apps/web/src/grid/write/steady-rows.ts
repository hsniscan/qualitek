// A list that is being written in (decision 0024, section 4): saving a cell never moves a row, and a row
// that leaves the filter by what was written into it does not make the next page skip another. Plain
// functions; steady-pages.ts asks with them.

interface Row {
  readonly id: string
}

/** Rows the server gives at a time, and so how many of them may have left the list before a page. */
export const MOST_ROWS = 200

/**
 * The question for the rows after those that are there. Every record that was changed may have left the
 * list at the server, and the rest has moved up by as many. Null: too many were; the list is to be read
 * again first.
 */
export function askedAfter(
  shown: number,
  changed: number,
): { readonly offset: number; readonly limit: number } | null {
  if (changed > MOST_ROWS) return null
  return { offset: Math.max(0, shown - changed), limit: MOST_ROWS }
}

/**
 * Of an answer to `askedAfter` the rows that are not in the table yet, at most `size`. `next`: where to
 * ask on when all of them were there already, or too few are new; null when there is nothing after them.
 * `hasMore`: there are rows after the ones that are taken.
 */
export function newRows<R extends Row>(
  { rows, hasMore }: { readonly rows: readonly R[]; readonly hasMore: boolean },
  offset: number,
  known: ReadonlySet<string>,
  size: number,
): { readonly rows: readonly R[]; readonly next: number | null; readonly hasMore: boolean } {
  const fresh = rows.filter(({ id }) => !known.has(id))
  const isShort = fresh.length < size && hasMore
  const isCut = hasMore || fresh.length > size
  return { rows: fresh.slice(0, size), next: isShort ? offset + rows.length : null, hasMore: isCut }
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
