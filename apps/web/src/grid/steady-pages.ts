import { PAGE_ROWS, type Pages } from './pages.ts'
import type { GridRow, RowPage, RowSource } from './types.ts'
import { askedAfter, newRows, renewed } from './write/steady-rows.ts'

// The pages of a list that is being written in (decision 0024, section 4). What was written stays where
// it is on screen, though it may have left the list at the server, where the rest has moved up.

export type PageAnswer = RowPage | 'busy' | null

const isPage = (answer: PageAnswer): answer is RowPage => answer !== null && answer !== 'busy'
/** While somebody writes fast an answer may always come a moment too late. */
const MOST_TRIES = 3

/** Whoever writes in the list is told of every row that is read, and when it was asked for. */
export function toldTo({ rows, writes }: RowSource): RowSource['rows'] {
  if (writes === undefined) return rows
  return async (range) => {
    const turn = writes.turn()
    const answer = await rows(range)
    if (isPage(answer)) writes.saw(answer.rows, turn)
    return answer
  }
}

export interface SteadyPage {
  readonly rows: RowSource['rows']
  readonly page: number
  readonly pages: Pages
  /** How many records this person has written since the list was read. */
  readonly changed: () => number
}

/** The rows of the pages before this one. Those after it are read again when they have the same. */
const before = (pages: Pages, page: number): ReadonlySet<string> =>
  new Set([...pages].flatMap(([at, rows]) => (at < page ? rows.map(({ id }) => id) : [])))

async function nextRows(
  { rows: ask, page, pages }: SteadyPage,
  changed: number,
): Promise<PageAnswer | 'too_many'> {
  const first = askedAfter(page * PAGE_ROWS, changed)
  if (first === null) return 'too_many'
  const known = before(pages, page)
  let found: readonly GridRow[] = []
  let { offset } = first
  for (;;) {
    const answer = await ask({ offset, limit: first.limit })
    if (!isPage(answer)) return answer
    const { rows, next, hasMore } = newRows(answer, offset, known, PAGE_ROWS - found.length)
    found = [...found, ...rows]
    if (next === null) return { rows: found, hasMore }
    offset = next
  }
}

/** A page of the list. 'too_many': the list is to be read from its beginning first. */
export async function readPage(asked: SteadyPage): Promise<PageAnswer | 'too_many'> {
  const { rows: ask, page, changed } = asked
  for (let left = MOST_TRIES; ; left -= 1) {
    const then = changed()
    const answer =
      then === 0
        ? await ask({ offset: page * PAGE_ROWS, limit: PAGE_ROWS })
        : await nextRows(asked, then)
    // Written while it was on its way: more rows may have moved up than were asked for again.
    if (left === 1 || !isPage(answer as PageAnswer) || changed() === then) return answer
  }
}

/** The rows of a page as they are now, for those that are there: null when they could not be read. */
export async function readAgain(
  { rows: ask, page, changed }: SteadyPage,
  shown: readonly GridRow[],
  written: ReadonlySet<string>,
): Promise<{ readonly rows: readonly GridRow[]; readonly isMoved: boolean } | 'busy' | null> {
  const asked = askedAfter(page * PAGE_ROWS, changed())
  // So many have moved that nobody knows where these are now: they stay as they are.
  if (asked === null) return { rows: shown, isMoved: true }
  const answer = await ask(asked)
  return isPage(answer)
    ? renewed(shown, answer.rows, written, page * PAGE_ROWS - asked.offset)
    : answer
}
