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
 * So many rows at the edge of a page are looked at where another is put beside it. One alone may have moved with the
 * rest, or have gone to another place in the list by itself: then what stands beside it there has never stood here.
 */
export const EDGE_ROWS = 2

/** Whether these stand in the answer one right after the other; of others only what is passed over is between them. */
export function standTogether(
  rows: readonly Row[],
  ids: readonly string[],
  isPassed: (id: string) => boolean,
): boolean {
  const there = rows.flatMap(({ id }) => (ids.includes(id) || !isPassed(id) ? [id] : []))
  const from = there.indexOf(ids[0] ?? '')
  return from !== NOT_THERE && ids.every((id, at) => there[from + at] === id)
}

/**
 * Where the rows of the table end in an answer: behind the last of those that stand together. Others may have put a
 * row in between them, and taken one of them far away, which stands alone there.
 */
function endOfTable(
  rows: readonly Row[],
  beside: ReadonlySet<string>,
  known: ReadonlySet<string>,
): number {
  let [end, most, together] = [0, 0, 0]
  for (const [at, { id }] of rows.entries()) {
    if (beside.has(id)) together += 1
    else if (!known.has(id)) together -= 1
    if (beside.has(id) && together >= most) [end, most] = [at + 1, together]
  }
  return end
}

/**
 * Of an answer the rows that come after those in the table. `beside`: rows of the table that stand where they
 * stood; `known`: all of them. Null: none of the first is in the answer, so that rows may be missing between
 * the table and it. `isTop`: it begins with the first row of the list, and nothing can be. `isMoved`: others have
 * put rows in between those of the table. They are not after it, and the table says that there are some.
 */
export function goesOnAfter<R extends Row>(
  rows: readonly R[],
  beside: ReadonlySet<string>,
  known: ReadonlySet<string>,
  isTop: boolean,
): { readonly rows: readonly R[]; readonly isMoved: boolean } | null {
  const first = rows.findIndex(({ id }) => beside.has(id))
  if (first === NOT_THERE && !isTop) return null
  const from = Math.max(0, first)
  const end = from + endOfTable(rows.slice(from), beside, known)
  const isNew = ({ id }: R): boolean => !known.has(id)
  return {
    rows: rows.slice(end).filter(isNew),
    isMoved: rows.slice(isTop ? 0 : from, end).some(isNew),
  }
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
