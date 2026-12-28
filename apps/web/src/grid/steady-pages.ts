import { PAGE_ROWS, type Pages } from './pages.ts'
import type { GridRow, RowPage, RowSource } from './types.ts'
import { endsBefore, goesOnAfter, MOST_ROWS, renewed } from './write/steady-rows.ts'

// The pages of a list that is being written in (decision 0024, section 4). What was written stays where
// it is on screen, though it may have left the list at the server, where the rest has moved up. How far it
// has moved nobody can know, for writes and questions pass each other on the way: so a page is taken only
// where its answer also has a row that stands beside it on screen. What cannot be joined is asked for again
// elsewhere, and in the end said to be unread; it is never put there with a gap.

export type PageAnswer = RowPage | 'busy' | null

const isPage = <T extends RowPage>(answer: T | 'busy' | null): answer is T =>
  answer !== null && answer !== 'busy'
/** Asked for beside what is needed: what is written while the question is on its way. */
const SPARE = 20
/** Enough to find the place among some thousand rows; a list that joins nowhere has an end too. */
const MOST_QUESTIONS = 40
/** Where nothing stands beside the page: a write may come between counting and reading. */
const MOST_COUNTS = 4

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

/** So many rows had left the list before a page, when so many had been written. */
export interface Shift {
  readonly left: number
  readonly written: number
}
export const NO_SHIFT: Shift = { left: 0, written: 0 }

export interface SteadyPage {
  readonly rows: RowSource['rows']
  readonly page: number
  readonly pages: Pages
  /** Records this person has written since the list was read. */
  readonly written: () => ReadonlySet<string>
  /** As the last page has shown it. */
  readonly shift: Shift
  /** How many rows have left the list, by their number; null: nobody can say. */
  readonly countLeft: () => Promise<number | null>
}

export interface ReadPage extends RowPage {
  /** False: nobody knows whether the page after it, which is there, goes on where this one ends. */
  readonly isJoined: boolean
  readonly shift: Shift
}

/** At most so many have left: each that was written since the last page may have. */
const mostLeft = ({ shift, written }: SteadyPage): number =>
  shift.left + Math.max(0, written().size - shift.written)

/** As many of the last ones as of those before. Too few is found out, too many only costs a question. */
function likelyLeft(asked: SteadyPage): number {
  const { shift } = asked
  if (shift.written === 0) return mostLeft(asked)
  return shift.left + Math.ceil(((mostLeft(asked) - shift.left) * shift.left) / shift.written)
}

const idsOf = (rows: readonly GridRow[] | undefined): readonly string[] =>
  rows?.map(({ id }) => id) ?? []

interface Run {
  /** Every row of the pages right before this one, without a page missing between them. */
  readonly ids: ReadonlySet<string>
  /** They begin with the first row of the list. */
  readonly isWhole: boolean
}
function runBefore({ pages, page }: SteadyPage): Run {
  const ids: string[] = []
  let at = page - 1
  for (; pages.has(at); at -= 1) ids.push(...idsOf(pages.get(at)))
  return { ids: new Set(ids), isWhole: at === -1 }
}

/** One that was written may stand anywhere by now: it says nothing of the rows beside it. */
const steadyOf = (
  ids: Iterable<string>,
  { written }: Pick<SteadyPage, 'written'>,
): ReadonlySet<string> => {
  const moved = written()
  return new Set([...ids].filter((id) => !moved.has(id)))
}

/** The rows after those that are there. */
async function readOnward(asked: SteadyPage, run: Run): Promise<ReadPage | 'busy' | null> {
  const { rows: ask, page, pages, written } = asked
  const start = page * PAGE_ROWS
  let { shift } = asked
  let found: readonly GridRow[] = []
  let offset = Math.max(0, start - likelyLeft(asked) - SPARE)
  let back = PAGE_ROWS
  let isPassed = false
  for (let left = MOST_QUESTIONS; left > 0; left -= 1) {
    const { size } = written()
    const answer = await ask({ offset, limit: MOST_ROWS })
    if (!isPage(answer)) return answer
    const { rows, hasMore } = answer
    const known = new Set([...run.ids, ...idsOf(found)])
    const fresh = goesOnAfter(rows, steadyOf(known, asked), known, run.isWhole && offset === 0)
    if (fresh !== null) {
      const first = fresh[0]
      if (found.length === 0 && first !== undefined)
        shift = { left: Math.max(0, start - offset - rows.indexOf(first)), written: size }
      const taken = fresh.slice(0, PAGE_ROWS - found.length)
      found = [...found, ...taken]
      if (found.length === PAGE_ROWS || !hasMore) {
        const after = steadyOf(idsOf(pages.get(page + 1)), asked)
        const isJoined = !pages.has(page + 1) || after.has(fresh[taken.length]?.id ?? '')
        return { rows: found, hasMore: hasMore || fresh.length > taken.length, isJoined, shift }
      }
      ;[back, isPassed] = [PAGE_ROWS, false]
      offset += Math.max(1, rows.length - SPARE)
    } else if (offset > 0 && !isPassed) {
      // Too far on: more have left meanwhile than were counted.
      offset = Math.max(0, offset - back)
      back *= 2
    } else {
      if (!hasMore) return null
      isPassed = true
      offset += Math.max(1, rows.length - SPARE)
    }
  }
  return null
}

/** The rows before those that are there; undefined: they could not be joined to them. */
async function readBackward(asked: SteadyPage): Promise<ReadPage | 'busy' | null | undefined> {
  const { rows: ask, page, pages, written } = asked
  const start = page * PAGE_ROWS
  let offset = Math.max(0, start - mostLeft(asked) - SPARE)
  for (let left = MOST_COUNTS; left > 0; left -= 1) {
    const { size } = written()
    const answer = await ask({ offset, limit: MOST_ROWS })
    if (!isPage(answer)) return answer
    const after = idsOf(pages.get(page + 1))
    const below = steadyOf(after, asked)
    const end = answer.rows.findIndex(({ id }) => below.has(id))
    const rows = endsBefore(answer.rows, below, new Set(after), PAGE_ROWS)
    if (rows !== null) {
      const place = start + PAGE_ROWS + after.indexOf(answer.rows[end]?.id ?? '')
      const shift = { left: Math.max(0, place - offset - end), written: size }
      return { rows, hasMore: true, isJoined: true, shift }
    }
    if (end === -1 && !answer.hasMore) return undefined
    offset = end === -1 ? offset + PAGE_ROWS : Math.max(0, offset - PAGE_ROWS)
  }
  return undefined
}

/** A page that stands alone: by how many rows there were and are. */
async function readAlone(asked: SteadyPage): Promise<ReadPage | 'busy' | null> {
  const { rows: ask, page, pages, written, countLeft } = asked
  for (let left = MOST_COUNTS; ; left -= 1) {
    const { size } = written()
    const gone =
      size === asked.shift.written ? asked.shift.left : ((await countLeft()) ?? mostLeft(asked))
    const answer = await ask({ offset: Math.max(0, page * PAGE_ROWS - gone), limit: PAGE_ROWS })
    if (!isPage(answer)) return answer
    if (left === 1 || written().size === size)
      return { ...answer, isJoined: !pages.has(page + 1), shift: { left: gone, written: size } }
  }
}

/** A page of the list. Null also when nobody can say which rows come next. */
export async function readPage(asked: SteadyPage): Promise<ReadPage | 'busy' | null> {
  const { rows: ask, page, pages, written, shift } = asked
  if (written().size === 0) {
    const answer = await ask({ offset: page * PAGE_ROWS, limit: PAGE_ROWS })
    if (!isPage(answer)) return answer
    // Otherwise something was written while it was on its way, and the rest may have moved up before it.
    if (written().size === 0) return { ...answer, isJoined: true, shift }
  }
  const run = runBefore(asked)
  if (run.isWhole || steadyOf(run.ids, asked).size > 0) return readOnward(asked, run)
  const joined = pages.has(page + 1) ? await readBackward(asked) : undefined
  return joined === undefined ? readAlone(asked) : joined
}

export interface PageAgain {
  readonly rows: readonly GridRow[]
  readonly isMoved: boolean
  /** Of what was read, also around the page: the records this person has written. */
  readonly own: readonly string[]
}

/** The rows of a page as they are now, for those that are there: null when they could not be read. */
export async function readAgain(
  asked: SteadyPage,
  shown: readonly GridRow[],
): Promise<PageAgain | 'busy' | null> {
  const start = asked.page * PAGE_ROWS
  const first = Math.max(0, start - mostLeft(asked) - SPARE)
  const read = new Map<string, GridRow>()
  const steady = [...steadyOf(idsOf(shown), asked)]
  for (let offset = first; offset < start + PAGE_ROWS; offset += MOST_ROWS) {
    const answer = await asked.rows({ offset, limit: MOST_ROWS })
    if (!isPage(answer)) return answer
    for (const row of answer.rows) read.set(row.id, row)
    if (!answer.hasMore || steady.every((id) => read.has(id))) break
  }
  const written = asked.written()
  const own = [...read.keys()].filter((id) => written.has(id))
  return { ...renewed(shown, [...read.values()], written, start - first), own }
}
