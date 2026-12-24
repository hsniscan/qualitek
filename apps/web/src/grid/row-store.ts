import { withNewRows } from './new-section.ts'
import {
  nextPage,
  PAGE_ROWS,
  pageOf,
  pagesAfterLoss,
  placeOf,
  rowIn,
  totalAfter,
  withoutAfter,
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
  readonly look: (sight: Sight) => void
  /** Nobody looks at this list any more: what is on its way is the last that was asked for. */
  readonly leave: () => void
  readonly retry: () => void
  /** Reads what is on screen again, without a sign; the rest is read again when it is come to. */
  readonly refresh: () => void
  /** The same, asked for by nobody: while this person writes in the list every row stays where it is. */
  readonly renew: () => void
}

interface State {
  readonly pages: Pages
  /** Read before the last refresh: shown until they are read again. */
  readonly old: ReadonlySet<number>
  readonly counted: number | null | false
  /** By the pages that were read; it wins over the count. */
  readonly end: number | null
  readonly failed: RowsSeen['failed']
  readonly readAt: number | null
  readonly isMoved: boolean
  readonly since: number
}

const EMPTY: State = {
  ...{ pages: new Map(), old: new Set(), counted: null, end: null, failed: false, readAt: null },
  ...{ isMoved: false, since: 0 },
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
  let asking = false
  let asked = 0
  /** Goes up with every refresh: an answer to a question from before says what was, not what is. */
  let turn = 0
  /** When the list was opened or read again: its pages are asked for after that. */
  let turnAt = 0
  let counting = 0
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
    const { pages, old, counted, end, failed, readAt, isMoved, since } = one
    if (pages.size === 0 && left !== undefined) return { ...left, stale: true, failed }
    const ends = [...pages].map(([page, { length }]) =>
      length > 0 ? page * PAGE_ROWS + length : 0,
    )
    const read = Math.max(0, ...ends)
    return {
      list,
      total:
        end ??
        (typeof counted === 'number' ? Math.max(counted, read) : read + (pages.size === 0 ? 0 : 1)),
      counted,
      rowAt: (row) => rowIn(pages, row),
      placeOf: (id) => placeOf(pages, id),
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
    const { pages } = state
    const one: SteadyPage = { rows, page, pages, written, shift, countLeft }
    const shown = isInPlace ? pages.get(page) : undefined
    if (shown === undefined) {
      const answer = await answerOf(() => readPage(one))
      asking = false
      if (mine === turn) take(page, answer)
    } else {
      const answer = await answerOf(() => readAgain(one, shown))
      asking = false
      if (mine === turn) takeAgain(page, answer)
    }
    if (mine === turn && state.failed === false && state.readAt !== turnAt)
      change({ readAt: turnAt, since: listTurn })
    void ask()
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

  function take(page: number, answer: ReadPage | 'busy' | null): void {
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
    const held = answer.isJoined ? state.pages : withoutAfter(state.pages, page)
    const pages = withPage(held, page, answer, sight ?? TOP)
    const old = new Set([...state.old].filter((other) => other !== page && pages.has(other)))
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
    const end = total === state.counted ? state.end : total
    if (total === null || known === null || total >= known || isWritten) {
      change({ pages, old, end })
      return
    }
    const kept = pagesAfterLoss(pages, sight ?? TOP, total)
    const others = [...kept.keys()].filter((other) => other !== page)
    change({ pages: new Map([...kept, [page, answer.rows]]), old: new Set(others), end: total })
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
    if (beyond === undefined) change({ counted: counted ?? before })
    else {
      // A page that was read has said where the list ends at the latest.
      const limit = beyond * PAGE_ROWS
      const total = Math.min(counted ?? limit, limit)
      const kept = pagesAfterLoss(state.pages, sight ?? TOP, total)
      // The empty page stays: without a page nothing would be known of the list.
      const pages = new Map([...kept, [beyond, []] as const])
      const end = total === counted ? null : limit
      change({ counted: counted ?? false, end, pages, old: new Set(pages.keys()) })
    }
    void ask()
  }

  function refresh(): void {
    asked = 0
    turn += 1
    turnAt = Date.now()
    listTurn = writes?.turn() ?? 0
    ;[list, shift] = [nextList(), NO_SHIFT]
    isEndLost = false
    isInPlace = false
    const { first, end } = sight ?? TOP
    const near = [...state.pages].filter(
      ([page]) => page >= pageOf(first) && page <= pageOf(Math.max(first, end - 1)),
    )
    const old = new Set(near.map(([page]) => page))
    change({ pages: new Map(near), old, end: null, failed: false, isMoved: false })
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
      sight = next
      asked = 0
      void ask()
      if (isFirst) void count()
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
