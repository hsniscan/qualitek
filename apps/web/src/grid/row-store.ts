import { withNewRows } from './new-section.ts'
import {
  isNeeded,
  nextPage,
  PAGE_ROWS,
  pageBeside,
  pageOf,
  pagesAfterLoss,
  placeOf,
  rowIn,
  totalAfter,
  withoutAfter,
  withoutBefore,
  withPage,
  type Pages,
  type Sight,
} from './pages.ts'
import {
  NO_SHIFT,
  readAgain,
  readPage,
  toldTo,
  type ReadPage,
  type SteadyPage,
} from './steady-pages.ts'
import type { GridRow, RowSource } from './types.ts'

// Reads the rows of one list as the person moves through it. One request at a time, and none is given
// up on the way: its answer is kept, for a request that was dropped would still hold one of the few
// places the server has for this person (decision 0021, section 3).

export interface ListSeen {
  /** Another number with every list, and with every reading of it from the beginning: a place is one in this. */
  readonly list: number
  /** As far as it is known; until the count is there, the rows read and those surely after them. */
  readonly total: number
  /** Null while it is being counted; false when it could not be. */
  readonly counted: number | null | false
  readonly rowAt: (row: number) => GridRow | undefined
  readonly placeOf: (id: string) => number | null
  /**
   * For a row that is not read: the page beside its own, as that was read. It is known by it from then on, and by no
   * number: null, there is none, and nobody can say which row will come there. `from`: it is so many rows from this
   * one, and the page must be on that side, and of the same reading.
   */
  readonly anchorOf: (row: number, from?: number) => number | null
  /** The row that is there by now is the one that was counted from there: the server has shown the two together. */
  readonly isAnchored: (row: number, anchor: number) => boolean
  /** False: what stands there in the table is of two readings of the list, and nobody has seen that it is one. */
  readonly isOneWith: (row: number, to: number) => boolean
  /** These are the rows of the list before; the first ones of this list are on their way, and not failed. */
  readonly stale: boolean
  /** 'busy': the server was, however often it was asked. */
  readonly failed: boolean | 'busy'
  /** Some of the rows are those of before the last refresh. */
  readonly old: boolean
  /** When what is there was asked for, by the clock of the page: nothing in it is older. Null: nothing is. */
  readonly readAt: number | null
  /** Others have changed which rows there are, or their order; it is left as it was until it is asked for. */
  readonly isMoved: boolean
  /** When it was read, counted with the writes: a record that was opened since may not be in it. */
  readonly since: number
}

/** The list, and under it the rows that are typed there. */
export interface RowsSeen extends ListSeen {
  readonly inList: ListSeen
  readonly newRows: readonly GridRow[]
  /** So many rows of the list stand over them. */
  readonly listed: number
}

export interface RowStore {
  readonly source: RowSource
  readonly subscribe: (listener: () => void) => () => void
  readonly seen: () => RowsSeen
  /** Says what is on screen; what is missing there is asked for at once. */
  readonly look: (sight: Omit<Sight, 'stand'>) => void
  /** Where the person stands in the list: that page is not let go of. */
  readonly stand: (row: number | null) => void
  /** Nobody looks at this list any more: what is on its way is the last that was asked for. */
  readonly leave: () => void
  readonly retry: () => void
  /** Reads what is on screen again, without a sign; the rest is read again when it is come to. */
  readonly refresh: () => void
  /** The same, asked for by nobody: while this person writes in the list every row stays where it is. */
  readonly renew: () => void
}

/** One reading of one page: another number with every one that has not shown the same rows. */
interface Reading {
  readonly id: number
  /** The readings of the pages that were seen to stand beside it. */
  readonly beside: readonly number[]
}
type Readings = ReadonlyMap<number, Reading>

interface State {
  readonly pages: Pages
  /** Of those pages; also of some that are there no more. */
  readonly readings: Readings
  /** Read before the last refresh: shown until they are read again. */
  readonly old: ReadonlySet<number>
  readonly counted: number | null | false
  /** Where the last page that was read has shown the end; it wins over the count. */
  readonly end: number | null
  /** At least so many: a page that was read goes on behind its last row. It says nothing of how many there are. */
  readonly least: number
  readonly failed: RowsSeen['failed']
  readonly readAt: number | null
  readonly isMoved: boolean
  readonly since: number
}

const EMPTY: State = {
  ...{ pages: new Map(), old: new Set(), counted: null, end: null, failed: false, readAt: null },
  ...{ isMoved: false, since: 0, least: 0, readings: new Map() },
}
/**
 * Requests for what is on screen now. It never takes as many; but a list that kept giving one record
 * in two pages would have each of them read again for ever.
 */
const MOST_AT_ONCE = 12
let lists = 0
const nextList = (): number => {
  lists += 1
  return lists
}
let lastReading = 0
const nextReading = (): number => {
  lastReading += 1
  return lastReading
}
const isSameRows = (some: readonly GridRow[] | undefined, others: readonly GridRow[]): boolean =>
  some?.length === others.length && others.every(({ id }, at) => id === some[at]?.id)
const TOP: Sight = { first: 0, end: 1, way: 1 }
const NONE: readonly GridRow[] = []

/** `before`: what stays on screen until the first rows of this list are there. */
export function createRowStore(source: RowSource, before?: RowsSeen): RowStore {
  let state = EMPTY
  /** One that had no rows has nothing to leave on screen. */
  let left = before?.readAt === null ? undefined : before?.inList
  /** Nothing of it was read yet. */
  let isNew = true
  let sight: Sight | null = null
  let stand: number | null = null
  let asking = false
  let asked = 0
  /** Goes up with every refresh: an answer to a question from before says what was, not what is. */
  let turn = 0
  /** When the list was opened or read again: its pages are asked for after that. */
  let turnAt = 0
  let counting = 0
  /** The count that is there was asked for with this reading of the list. */
  let isCounted = false
  /** It was there before the rows, while some of what it has still stood under the list: it would be counted twice. */
  let early: number | null = null
  /** A page beyond the end was asked for: nothing more is until it is known where the list ends. */
  let isEndLost = false
  /** When the list was read from its beginning, counted with the writes. */
  let listTurn = 0
  let list = nextList()
  /** How many rows had left it, as the last page has shown. */
  let shift = NO_SHIFT
  /** What is old is read again where it stands. */
  let isInPlace = false
  let inList = seenOf(state)
  const { writes } = source
  const rows = toldTo(source)
  const written = (): ReadonlySet<string> => writes?.changedSince(listTurn) ?? new Set()
  const listeners = new Set<() => void>()
  let whole = withNewRows(inList, [])
  /** The same object for as long as neither has changed. */
  function seen(): RowsSeen {
    const newRows = writes?.newRows?.(inList.since) ?? NONE
    if (whole.inList !== inList || whole.newRows !== newRows) whole = withNewRows(inList, newRows)
    return whole
  }
  const tell = (): void => {
    for (const listener of [...listeners]) listener()
  }
  let stopTelling = (): void => undefined

  function seenOf(one: State): ListSeen {
    const { pages, readings, old, counted, end, least, failed } = one
    const { readAt, isMoved, since } = one
    const isStill = isInPlace
    if (pages.size === 0 && left !== undefined) return { ...left, stale: true, failed }
    const ends = [...pages].map(([page, { length }]) =>
      length > 0 ? page * PAGE_ROWS + length : 0,
    )
    const read = Math.max(0, ...ends)
    const isBeside = (page: number, by: number): boolean =>
      readings.get(page)?.beside.includes(readings.get(by)?.id ?? NaN) === true
    // One that is read again where it stands is as it was.
    const isMixed = (page: number, by: number): boolean => !isStill && old.has(page) !== old.has(by)
    const isOne = (page: number, by: number): boolean =>
      !isMixed(page, by) || isBeside(page, by) || isBeside(by, page)
    return {
      list,
      total:
        end ??
        (typeof counted === 'number'
          ? Math.max(counted, read, least)
          : read + (pages.size === 0 ? 0 : 1)),
      counted,
      rowAt: (row) => rowIn(pages, row),
      placeOf: (id) => placeOf(pages, id),
      anchorOf: (row, from) => {
        const page = pageBeside(pages, row, from)
        const isKnown = page !== null && (from === undefined || isOne(pageOf(from), page))
        return isKnown ? (readings.get(page)?.id ?? null) : null
      },
      isOneWith: (row, to) => isOne(pageOf(row), pageOf(to)),
      isAnchored: (row, anchor) => readings.get(pageOf(row))?.beside.includes(anchor) === true,
      stale: false,
      failed,
      old: old.size > 0,
      readAt,
      ...{ isMoved, since },
    }
  }

  function change(next: Partial<State>): void {
    state = { ...state, ...next }
    inList = seenOf(state)
    tell()
  }

  const isRead = (page: number): boolean => state.pages.has(page) && !state.old.has(page)

  function wanted(): number | null {
    if (sight === null || state.failed !== false || isEndLost || asked >= MOST_AT_ONCE) return null
    // Nothing is known of the list yet: it begins at the top, wherever the one before was left.
    if (state.pages.size === 0) return 0
    return nextPage(isRead, sight, inList.total)
  }

  /** Null also when it throws: nothing may be left waiting for an answer that does not come. */
  async function answerOf<T>(question: () => Promise<T | null>): Promise<T | null> {
    try {
      return await question()
    } catch {
      return null
    }
  }

  /** Rows that were in the list when it was opened, and are not any more. */
  async function countLeft(): Promise<number | null> {
    const { counted } = state
    if (typeof counted !== 'number') return null
    const now = await answerOf(source.count)
    if (now === null) return null
    // Those that were typed under the list since are counted there too, and would hide as many that have left.
    const added = seen().newRows.filter(({ isNew }) => isNew === 'saved').length
    return Math.min(Math.max(0, counted + added - now), written().size)
  }

  async function ask(): Promise<void> {
    const page = asking ? null : wanted()
    if (page === null) return
    asking = true
    asked += 1
    const mine = turn
    const { pages, readings } = state
    // Where a page is read again in its place, the others are put beside it as it stands.
    const old = isInPlace ? new Set<number>() : state.old
    const { way } = sight ?? TOP
    const one: SteadyPage = { rows, page, pages, old, way, written, shift, countLeft }
    const shown = isInPlace ? pages.get(page) : undefined
    if (shown === undefined) {
      const answer = await answerOf(() => readPage(one))
      asking = false
      if (mine === turn) take(page, answer, readings)
    } else {
      const answer = await answerOf(() => readAgain(one, shown))
      asking = false
      if (mine === turn) takeAgain(page, answer)
    }
    if (mine === turn && state.failed === false && !isRenewed())
      change({ readAt: turnAt, since: listTurn, ...countedNow() })
    void ask()
  }

  /** Rows were read since the list was opened or read again. */
  const isRenewed = (): boolean => state.readAt === turnAt && state.since === listTurn
  /** Records under the list that were opened after `since`. */
  const addedSince = (since: number): number =>
    (writes?.newRows?.(since) ?? NONE).filter(({ isNew }) => isNew === 'saved').length

  /**
   * The rows that stood under the list are in it from now on, and so is their number: what was counted before did not
   * have them, and until it is counted again it would be said that they are gone.
   */
  function countedNow(): Partial<State> {
    const counted = early
    early = null
    if (counted !== null) return { counted }
    if (isCounted || typeof state.counted !== 'number') return {}
    const moved = addedSince(state.since) - addedSince(listTurn)
    return { counted: state.counted + Math.max(0, moved) }
  }

  /** Not read, and nobody waits for them now: under this question those of the one before would be taken for its answer. */
  function fail(answer: 'busy' | null): void {
    if (state.pages.size === 0) left = undefined
    change({ failed: answer ?? true })
  }

  function takeAgain(page: number, answer: Awaited<ReturnType<typeof readAgain>>): void {
    if (answer === null || answer === 'busy') {
      fail(answer)
      return
    }
    const old = new Set([...state.old].filter((other) => other !== page))
    const pages = new Map([...state.pages, [page, answer.rows]])
    change({ pages, old, isMoved: state.isMoved || answer.isMoved })
  }

  /** `read`: when it was asked for; by those pages it was seen what stands beside it. */
  function readingOf(page: number, { rows: now, beside }: ReadPage, read: Readings): Reading {
    const was = state.old.has(page) ? state.readings.get(page) : undefined
    const isAsItWas = was !== undefined && isSameRows(state.pages.get(page), now)
    return {
      id: isAsItWas ? was.id : nextReading(),
      beside: beside.flatMap((one) => read.get(one)?.id ?? []),
    }
  }

  function take(page: number, answer: ReadPage | 'busy' | null, read: Readings): void {
    if (answer === null || answer === 'busy') {
      fail(answer)
      return
    }
    // Another list begins at its top: where the one before was left is looked at no more.
    if (isNew && before !== undefined && sight !== null) {
      sight = { first: 0, end: sight.end - sight.first, way: 1 }
    }
    ;[isNew, left] = [false, undefined]
    shift = answer.shift
    // What does not lead on to it is read again: between them somebody would pass a row by, and count wrong.
    const onward = answer.isJoined ? state.pages : withoutAfter(state.pages, page)
    const held = answer.isApart === true ? withoutBefore(onward, page) : onward
    // What is to be read again anyhow stays on screen until then.
    const waiting = isInPlace ? [] : [...state.pages].filter(([one]) => state.old.has(one))
    const pages = withPage(new Map([...held, ...waiting]), page, answer, sight ?? TOP)
    state = {
      ...state,
      readings: new Map([...state.readings, [page, readingOf(page, answer, read)]]),
    }
    const old = new Set([...state.old].filter((other) => other !== page && pages.has(other)))
    const isMoved = state.isMoved || answer.isMoved === true
    // Rows have left the list by what was written into them, and are still there: it ends where it ends.
    const isWritten = written().size > 0
    if (page > 0 && answer.rows.length === 0 && !isWritten) {
      // The list became shorter, nobody knows by how much. Going back page by page would take minutes.
      isEndLost = true
      change({ pages, old })
      void count(page)
      return
    }
    const known = state.end ?? (state.counted === false ? null : state.counted)
    const total = totalAfter(known, page, answer)
    // That more follows is no end: the count, which may be older or on its way, says how much.
    const isEnd = !answer.hasMore && total !== state.counted
    const end = isEnd || total === state.end ? total : answer.hasMore ? null : state.end
    const least = answer.hasMore ? page * PAGE_ROWS + answer.rows.length + 1 : 0
    if (total === null || known === null || total >= known || isWritten) {
      change({ pages, old, end, least: Math.max(state.least, least), isMoved })
      return
    }
    const kept = pagesAfterLoss(pages, sight ?? TOP, total)
    const others = [...kept.keys()].filter((other) => other !== page)
    change({
      pages: new Map([...kept, [page, answer.rows]]),
      old: new Set(others),
      end: total,
      least: 0,
    })
  }

  /** `beyond`: a page that was asked for and had nothing; the list ends before it, whatever the count says. */
  async function count(beyond?: number): Promise<void> {
    counting += 1
    const mine = counting
    const counted = await answerOf(source.count)
    if (mine !== counting) return
    isEndLost = false
    // One that could not be read again leaves the number that was.
    const before = typeof state.counted === 'number' ? state.counted : false
    isCounted = counted !== null
    if (beyond === undefined) {
      const isEarly = state.readAt !== null && !isRenewed() && addedSince(state.since) > 0
      if (isEarly) early = counted
      else change({ counted: counted ?? before })
    } else {
      // A page that was read has said where the list ends at the latest.
      const limit = beyond * PAGE_ROWS
      const total = Math.min(counted ?? limit, limit)
      const kept = pagesAfterLoss(state.pages, sight ?? TOP, total)
      // The empty page stays: without a page nothing would be known of the list.
      const pages = new Map([...kept, [beyond, []] as const])
      const end = total === counted ? null : limit
      change({ counted: counted ?? false, end, least: 0, pages, old: new Set(pages.keys()) })
    }
    void ask()
  }

  function refresh(): void {
    asked = 0
    turn += 1
    turnAt = Date.now()
    listTurn = writes?.turn() ?? 0
    ;[isCounted, early] = [false, null]
    ;[list, shift] = [nextList(), NO_SHIFT]
    isEndLost = false
    isInPlace = false
    const { first, end } = sight ?? TOP
    const near = [...state.pages].filter(([page]) => isNeeded({ first, end, way: 1, stand }, page))
    const old = new Set(near.map(([page]) => page))
    change({ pages: new Map(near), old, end: null, least: 0, failed: false, isMoved: false })
    void ask()
    void count()
  }

  function renew(): void {
    if (writes?.isWriting() !== true && written().size === 0) {
      refresh()
      return
    }
    asked = 0
    turn += 1
    turnAt = Date.now()
    isInPlace = true
    // Not counted: the rows that have left the list are still here.
    change({ old: new Set(state.pages.keys()), failed: false })
    void ask()
  }

  return {
    source,
    subscribe: (listener) => {
      if (listeners.size === 0) stopTelling = writes?.subscribe?.(tell) ?? stopTelling
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) stopTelling()
      }
    },
    seen,
    look: (next) => {
      const isFirst = sight === null
      if (turnAt === 0) {
        turnAt = Date.now()
        listTurn = writes?.turn() ?? 0
      }
      sight = { ...next, stand }
      asked = 0
      void ask()
      if (isFirst) void count()
    },
    stand: (row) => {
      stand = row
      if (sight !== null) sight = { ...sight, stand }
    },
    leave: () => {
      sight = null
    },
    retry: () => {
      asked = 0
      change({ failed: false })
      void ask()
      if (state.counted === false) void count()
    },
    refresh,
    renew,
  }
}
