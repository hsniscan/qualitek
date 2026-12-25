import { PAGE_ROWS, type Pages } from './pages.ts'
import type { GridRow, RowPage, RowSource } from './types.ts'
import {
  EDGE_ROWS,
  endsBefore,
  goesOnAfter,
  MOST_ROWS,
  renewed,
  standTogether,
} from './write/steady-rows.ts'

// The pages of a list, each put beside those that are there (decision 0021, section 3; 0024, section 4). A page is
// asked for with the rows that stand beside it on screen. Where they are in the answer, it goes on from there. If not,
// others have put rows in or taken some away since: the rows are looked for near by, and the page goes on where they
// are now. So nobody passes a row by, and nothing moves under whoever is there.
//
// What this person has written stays where it is on screen too, though it may have left the list at the server, where
// the rest has moved up. How far it has moved nobody can know, for writes and questions pass each other on the way.
// What cannot be joined there is asked for again elsewhere, and in the end said to be unread; it is never put there
// with a gap.
//
// `beside` says of which page it was seen, in one answer of the server, that the new one follows row upon row. On that
// alone rests what somebody types into a row that is still on its way (decision 0024, section 1).

export type PageAnswer = RowPage | 'busy' | null

const isPage = <T extends RowPage>(answer: T | 'busy' | null): answer is T =>
  answer !== null && answer !== 'busy'
/** Asked for beside what is needed: what is written while the question is on its way. */
const SPARE = 20
/** Enough to find the place among some thousand rows; a list that joins nowhere has an end too. */
const MOST_QUESTIONS = 40
/** Where nobody here has written: the page as it came will do, and those beside it are read again. */
const FEW_QUESTIONS = 2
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

/** So many rows had left the list before a page, when so many had been written. Less than none: others came in. */
export interface Shift {
  readonly left: number
  readonly written: number
}
export const NO_SHIFT: Shift = { left: 0, written: 0 }

export interface SteadyPage {
  readonly rows: RowSource['rows']
  readonly page: number
  readonly pages: Pages
  /** Those are to be read again: no page is looked for elsewhere because of them. */
  readonly old: ReadonlySet<number>
  /** Which way the person is going: the page they come from stays, whatever others have done. */
  readonly way: 1 | -1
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
  /** True: others have moved the list since the page before it was read, which does not lead on to this one. */
  readonly isApart?: boolean
  /** The pages that the server has shown to stand beside it, by their numbers: the rows at their edge and its own. */
  readonly beside: readonly number[]
  /** True: others have put rows in between those that are there. */
  readonly isMoved?: boolean
  readonly shift: Shift
}

/** At most so many have left: each that was written since the last page may have. */
const mostLeft = ({ shift, written }: SteadyPage): number =>
  shift.left + Math.max(0, written().size - shift.written)

/** As many of the last ones as of those before. Too few is found out, too many only costs a question. */
function likelyLeft(asked: SteadyPage): number {
  const { shift } = asked
  if (shift.written === 0) return mostLeft(asked)
  const share = Math.max(0, shift.left) / shift.written
  return shift.left + Math.ceil((mostLeft(asked) - shift.left) * share)
}

const idsOf = (rows: readonly GridRow[] | undefined): readonly string[] =>
  rows?.map(({ id }) => id) ?? []

interface Run {
  /** Every row of the pages right before this one, in their order, without a page missing between them. */
  readonly ids: ReadonlySet<string>
  /** They begin with the first row of the list. */
  readonly isWhole: boolean
}
function runBefore({ pages, page, old }: Pick<SteadyPage, 'pages' | 'page' | 'old'>): Run {
  let ids: readonly string[] = []
  let at = page - 1
  for (; pages.has(at) && !old.has(at); at -= 1) ids = [...idsOf(pages.get(at)), ...ids]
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

/** The rows of the table by which the one beside them is known; where all of them were written, those. */
const edgeOf = (ids: ReadonlySet<string>, asked: SteadyPage): readonly string[] => {
  const steady = steadyOf(ids, asked)
  return [...(steady.size === 0 ? ids : steady)]
}
/** What was written may stand anywhere between them. */
const passedBy = (
  known: ReadonlySet<string>,
  { written }: SteadyPage,
): ((id: string) => boolean) => {
  const moved = written()
  return (id) => known.has(id) && moved.has(id)
}

/** The rows after those that are there. */
async function readOnward(
  asked: SteadyPage,
  run: Run,
  most: number,
): Promise<ReadPage | 'busy' | null> {
  const { rows: ask, page, pages, written } = asked
  const start = page * PAGE_ROWS
  let { shift } = asked
  let found: readonly GridRow[] = []
  let offset = Math.max(0, start - likelyLeft(asked) - SPARE)
  let back = PAGE_ROWS
  let isPassed = false
  let isMoved = false
  let isSeen = true
  for (let left = most; left > 0; left -= 1) {
    const { size } = written()
    const answer = await ask({ offset, limit: MOST_ROWS })
    if (!isPage(answer)) return answer
    const { rows, hasMore } = answer
    const known = new Set([...run.ids, ...idsOf(found)])
    const after = goesOnAfter(rows, steadyOf(known, asked), known, run.isWhole && offset === 0)
    if (after !== null) {
      const fresh = after.rows
      isMoved ||= after.isMoved
      const first = fresh[0]
      if (found.length === 0 && first !== undefined)
        shift = { left: start - offset - rows.indexOf(first), written: size }
      const edge = [...edgeOf(known, asked).slice(-EDGE_ROWS), ...idsOf(fresh.slice(0, 1))]
      isSeen &&= standTogether(rows, edge, passedBy(known, asked))
      const taken = fresh.slice(0, PAGE_ROWS - found.length)
      found = [...found, ...taken]
      if (found.length === PAGE_ROWS || !hasMore) {
        const next = steadyOf(idsOf(pages.get(page + 1)), asked)
        const isJoined = !pages.has(page + 1) || next.has(fresh[taken.length]?.id ?? '')
        const isMore = hasMore || fresh.length > taken.length
        const beside = [...(isSeen ? [page - 1] : []), ...followedBy(asked, rows, found)]
        return { rows: found, hasMore: isMore, isJoined, beside, isMoved, shift }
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

/** The page after it, where that was seen to follow its last row. */
function followedBy(
  asked: SteadyPage,
  rows: readonly GridRow[],
  found: readonly GridRow[],
): readonly number[] {
  const after = new Set(idsOf(asked.pages.get(asked.page + 1)))
  const edge = [...idsOf(found.slice(-1)), ...edgeOf(after, asked).slice(0, EDGE_ROWS)]
  const isSeen = after.size > 0 && standTogether(rows, edge, passedBy(after, asked))
  return isSeen ? [asked.page + 1] : []
}

/** The rows before those that are there; undefined: they could not be joined to them. */
async function readBackward(
  asked: SteadyPage,
  most: number,
): Promise<ReadPage | 'busy' | null | undefined> {
  const { rows: ask, page, pages, written } = asked
  const start = page * PAGE_ROWS
  let offset = Math.max(0, start - mostLeft(asked) - SPARE)
  for (let left = most; left > 0; left -= 1) {
    const { size } = written()
    const answer = await ask({ offset, limit: MOST_ROWS })
    if (!isPage(answer)) return answer
    const after = idsOf(pages.get(page + 1))
    const below = steadyOf(after, asked)
    const end = answer.rows.findIndex(({ id }) => below.has(id))
    const rows = endsBefore(answer.rows, below, new Set(after), PAGE_ROWS)
    if (rows !== null) {
      const place = start + PAGE_ROWS + after.indexOf(answer.rows[end]?.id ?? '')
      const shift = { left: place - offset - end, written: size }
      const before = idsOf(pages.get(page - 1)).slice(-EDGE_ROWS)
      const edge = [...before, ...idsOf(rows.slice(0, 1))]
      const isLed = before.length > 0 && standTogether(answer.rows, edge, () => false)
      const beside = [...(isLed ? [page - 1] : []), ...followedBy(asked, answer.rows, rows)]
      return {
        ...{ rows, hasMore: true, isJoined: true, beside, shift },
        // Rows this person has written stay on screen wherever they are by now.
        isApart: before.length > 0 && !isLed && size === 0,
        // They stand above the first row of the table.
        isMoved: page === 0 && offset + answer.rows.findIndex(({ id }) => id === rows[0]?.id) > 0,
      }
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
      return {
        ...answer,
        ...{ isJoined: !pages.has(page + 1), beside: [], shift: { left: gone, written: size } },
      }
  }
}

const isSame = (rows: readonly GridRow[], others: readonly GridRow[]): boolean =>
  rows.length === others.length && rows.every(({ id }, at) => id === others[at]?.id)

/** A page of a list nobody here has written in, where it is to be, and whether those beside it still are. */
async function readBeside(asked: SteadyPage): Promise<ReadPage | 'busy' | null> {
  const { rows: ask, page, pages } = asked
  const before = pages.get(page - 1)?.slice(-EDGE_ROWS) ?? []
  const after = pages.get(page + 1)?.slice(0, EDGE_ROWS) ?? []
  // Alone it stands where the server has it, and so does the beginning of the list.
  const isAlone = page === 0 || before.length + after.length === 0
  const shift = isAlone ? NO_SHIFT : { ...asked.shift, written: 0 }
  const start = Math.max(0, page * PAGE_ROWS - shift.left)
  const lead = Math.min(before.length, start)
  const end = lead + PAGE_ROWS
  const offset = start - lead
  const answer = await ask({ offset, limit: end + after.length })
  if (!isPage(answer)) return answer
  const rows = answer.rows.slice(lead, end)
  const next = answer.rows.slice(end)
  const isLed = isSame(answer.rows.slice(0, lead), before)
  const isJoined = isSame(next, after)
  return {
    ...{ rows, shift, isJoined, hasMore: answer.hasMore || next.length > 0 },
    // Behind the end nothing is beside anything: where that is now will be asked for.
    isApart: rows.length > 0 && !isLed,
    beside: [
      ...(isLed && before.length > 0 ? [page - 1] : []),
      ...(isJoined && after.length > 0 ? [page + 1] : []),
    ],
  }
}

/**
 * Others have moved the list: the page as it goes on from the one the person comes from. Null: that is not near by, or
 * the page as it came does go on from it.
 */
async function readMoved(asked: SteadyPage, came: ReadPage): Promise<ReadPage | null> {
  const { page, pages, old, way } = asked
  const sides = [page - way, page + way]
  const from = sides.find((one) => (pages.get(one)?.length ?? 0) > 0 && !old.has(one))
  const isOff = from === page - 1 ? came.isApart === true : from === page + 1 && !came.isJoined
  // The list begins where it begins.
  if (!isOff || page === 0) return null
  const found =
    from === page - 1
      ? await readOnward(asked, { ...runBefore(asked), isWhole: false }, FEW_QUESTIONS)
      : await readBackward(asked, FEW_QUESTIONS)
  return found === undefined || !isPage(found) ? null : { ...found, isMoved: true }
}

/** A page of the list. Null also when nobody can say which rows come next. */
export async function readPage(asked: SteadyPage): Promise<ReadPage | 'busy' | null> {
  const { page, pages, written } = asked
  if (written().size === 0) {
    const answer = await readBeside(asked)
    if (!isPage(answer)) return answer
    const moved = written().size === 0 ? await readMoved(asked, answer) : null
    // By how much the list has moved elsewhere says nothing here: then it stands where the server has it.
    const isLost = moved === null && answer.shift.left !== 0 && answer.beside.length === 0
    const own = isLost ? await readBeside({ ...asked, shift: NO_SHIFT }) : (moved ?? answer)
    // Otherwise something was written while it was on its way, and the rest may have moved up before it.
    if (!isPage(own) || written().size === 0) return own
  }
  const run = runBefore({ pages, page, old: new Set() })
  if (run.isWhole || steadyOf(run.ids, asked).size > 0)
    return readOnward(asked, run, MOST_QUESTIONS)
  const joined = pages.has(page + 1) ? await readBackward(asked, MOST_COUNTS) : undefined
  return joined === undefined ? readAlone(asked) : joined
}

/** The rows of a page as they are now, for those that are there: null when they could not be read. */
export async function readAgain(
  asked: SteadyPage,
  shown: readonly GridRow[],
): Promise<{ readonly rows: readonly GridRow[]; readonly isMoved: boolean } | 'busy' | null> {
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
  return renewed(shown, [...read.values()], asked.written(), start - first)
}
