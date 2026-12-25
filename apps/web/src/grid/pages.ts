import type { GridRow, RowPage } from './types.ts'

// The rows that have been read, page by page, and which page to ask for next (decision 0021, section
// 3). Plain data and functions: who asks and waits is in row-store.ts.

export const PAGE_ROWS = 100
/** 3.000 rows; the pages farthest from what is on screen go first. */
const KEPT_PAGES = 30

export type Pages = ReadonlyMap<number, readonly GridRow[]>

export interface Sight {
  /** The first row on screen and the one after the last. */
  readonly first: number
  readonly end: number
  /** Which way the person is going: 1 down, -1 up. */
  readonly way: 1 | -1
  /** The row they stand in: its page stays, wherever they look, for they may go on from there. */
  readonly stand?: number | null
}

export const pageOf = (row: number): number => Math.floor(row / PAGE_ROWS)

export const rowIn = (pages: Pages, row: number): GridRow | undefined =>
  pages.get(pageOf(row))?.[row % PAGE_ROWS]

/** Of what is there the pages that are needed: those on screen, and that of the row somebody stands in. */
export const isNeeded = (sight: Sight, page: number): boolean =>
  pagesInSight(sight).includes(page) || (sight.stand != null && pageOf(sight.stand) === page)

/** The pages on screen, the one the person comes to first in front. */
function pagesInSight({ first, end, way }: Sight): readonly number[] {
  const last = pageOf(Math.max(first, end - 1))
  const list = Array.from({ length: last - pageOf(first) + 1 }, (_, i) => pageOf(first) + i)
  return way === 1 ? list : list.toReversed()
}

/**
 * The page to read now; null when there is nothing to read. What is on screen comes first, then the
 * next one the way the person is going. What lies between where they were and where they jumped to is
 * never asked for. `total`: of the rows, as far as it is known.
 */
export function nextPage(
  isRead: (page: number) => boolean,
  sight: Sight,
  total: number,
): number | null {
  const last = pageOf(Math.max(0, total - 1))
  const inSight = pagesInSight(sight)
  const ahead = (inSight.at(-1) ?? 0) + sight.way
  const wanted = [...inSight, ahead].find((page) => page >= 0 && page <= last && !isRead(page))
  return wanted ?? null
}

/**
 * The pages with one more. A record that stands in another page too has moved: that page is out of
 * date and goes, to be read again when it is needed.
 */
export function withPage(pages: Pages, page: number, { rows }: RowPage, sight: Sight): Pages {
  const ids = new Set(rows.map(({ id }) => id))
  const others = [...pages].filter(
    ([at, held]) => at !== page && !held.some(({ id }) => ids.has(id)),
  )
  const middle = pageOf((sight.first + sight.end) / 2)
  const far = (at: number): number => (isNeeded(sight, at) ? 0 : Math.abs(at - middle))
  const near = [...others, [page, rows] as const]
    .toSorted(([a], [b]) => far(a) - far(b))
    .slice(0, KEPT_PAGES)
  return new Map(near)
}

/** Of the pages beside that of a row the nearer one that is there; or the one on the side of `from`. */
export function pageBeside(pages: Pages, row: number, from?: number): number | null {
  const page = pageOf(row)
  const both = [page - 1, page + 1]
  const near = row % PAGE_ROWS < PAGE_ROWS / 2 ? both : both.toReversed()
  const sides = from === undefined ? near : [from < row ? page - 1 : page + 1]
  // One that has ended before its last row leaves room for others in between.
  const least = (one: number): number => (one < page ? PAGE_ROWS : 1)
  return sides.find((one) => (pages.get(one)?.length ?? 0) >= least(one)) ?? null
}

/** Without the page right before this one. */
export const withoutBefore = (pages: Pages, page: number): Pages =>
  new Map([...pages].filter(([at]) => at !== page - 1))

/** Without the pages that follow this one, up to the first that is not there. */
export function withoutAfter(pages: Pages, page: number): Pages {
  let end = page + 1
  while (pages.has(end)) end += 1
  return new Map([...pages].filter(([at]) => at <= page || at > end))
}

/**
 * What may stay of the pages once the list is known to be shorter, `total` rows long: some of the rows that were read
 * are gone and the rest have moved up, nobody knows which. Only what is needed stays, until it is read again, and
 * nothing past the end.
 */
export function pagesAfterLoss(pages: Pages, sight: Sight, total: number): Pages {
  return new Map(
    [...pages]
      .filter(([page]) => isNeeded(sight, page) && page * PAGE_ROWS < total)
      .map(([page, rows]) => [page, rows.slice(0, total - page * PAGE_ROWS)] as const),
  )
}

/** Where a record stands among the rows that have been read; null when it is not among them. */
export function placeOf(pages: Pages, id: string): number | null {
  for (const [page, rows] of pages) {
    const at = rows.findIndex((row) => row.id === id)
    if (at !== -1) return page * PAGE_ROWS + at
  }
  return null
}

/**
 * How many rows there are, by the count and by a page that was read. The page is right where they
 * disagree: a row that is there is there, and after the last page nothing follows.
 */
export function totalAfter(
  counted: number | null,
  page: number,
  { rows, hasMore }: RowPage,
): number | null {
  const end = page * PAGE_ROWS + rows.length
  if (!hasMore) {
    // An empty page says only that the list ends before it.
    return rows.length > 0 || page === 0 ? end : Math.min(counted ?? Infinity, page * PAGE_ROWS)
  }
  return counted === null ? null : Math.max(counted, end + 1)
}
