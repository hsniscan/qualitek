import {
  nextPage,
  PAGE_ROWS,
  pageOf,
  pagesAfterLoss,
  placeOf,
  rowIn,
  totalAfter,
  withPage,
  type Pages,
  type Sight,
} from './pages.ts'
import type { GridRow, RowPage, RowSource } from './types.ts'

// Reads the rows of one list as the person moves through it. One request at a time, and none is given
// up on the way: its answer is kept, for a request that was dropped would still hold one of the few
// places the server has for this person (decision 0021, section 3).

export interface RowsSeen {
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
}

const EMPTY: State = {
  ...{ pages: new Map(), old: new Set(), counted: null, end: null, failed: false, readAt: null },
}
/**
 * Requests for what is on screen now. It never takes as many; but a list that kept giving one record
 * in two pages would have each of them read again for ever.
 */
const MOST_AT_ONCE = 12
const TOP: Sight = { first: 0, end: 1, way: 1 }

/** `before`: what stays on screen until the first rows of this list are there. */
export function createRowStore(source: RowSource, before?: RowsSeen): RowStore {
  let state = EMPTY
  /** One that had no rows has nothing to leave on screen. */
  let left = before?.readAt === null ? undefined : before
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
  let snapshot = seenOf(state)
  const listeners = new Set<() => void>()

  function seenOf({ pages, old, counted, end, failed, readAt }: State): RowsSeen {
    if (pages.size === 0 && left !== undefined) return { ...left, stale: true, failed }
    const ends = [...pages].map(([page, { length }]) =>
      length > 0 ? page * PAGE_ROWS + length : 0,
    )
    const read = Math.max(0, ...ends)
    return {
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
    }
  }

  function change(next: Partial<State>): void {
    state = { ...state, ...next }
    snapshot = seenOf(state)
    for (const listener of [...listeners]) listener()
  }

  const isRead = (page: number): boolean => state.pages.has(page) && !state.old.has(page)

  function wanted(): number | null {
    if (sight === null || state.failed !== false || isEndLost || asked >= MOST_AT_ONCE) return null
    // Nothing is known of the list yet: it begins at the top, wherever the one before was left.
    if (state.pages.size === 0) return 0
    return nextPage(isRead, sight, snapshot.total)
  }

  /** Null also when it throws: nothing may be left waiting for an answer that does not come. */
  async function answerOf<T>(question: () => Promise<T | null>): Promise<T | null> {
    try {
      return await question()
    } catch {
      return null
    }
  }

  async function ask(): Promise<void> {
    const page = asking ? null : wanted()
    if (page === null) return
    asking = true
    asked += 1
    const mine = turn
    const answer = await answerOf(() => source.rows({ offset: page * PAGE_ROWS, limit: PAGE_ROWS }))
    asking = false
    if (mine === turn) {
      take(page, answer)
      if (state.failed === false && state.readAt !== turnAt) change({ readAt: turnAt })
    }
    void ask()
  }

  function take(page: number, answer: RowPage | 'busy' | null): void {
    if (answer === null || answer === 'busy') {
      // Not read, and nobody waits for them now: under this question those of the one before would be taken for its answer.
      if (state.pages.size === 0) left = undefined
      change({ failed: answer ?? true })
      return
    }
    // Another list begins at its top: where the one before was left is looked at no more.
    if (state.pages.size === 0 && before !== undefined && sight !== null) {
      sight = { first: 0, end: sight.end - sight.first, way: 1 }
    }
    const pages = withPage(state.pages, page, answer, sight ?? TOP)
    const old = new Set([...state.old].filter((other) => other !== page && pages.has(other)))
    if (page > 0 && answer.rows.length === 0) {
      // The list became shorter, nobody knows by how much. Going back page by page would take minutes.
      isEndLost = true
      change({ pages, old })
      void count(page)
      return
    }
    const known = state.end ?? (state.counted === false ? null : state.counted)
    const total = totalAfter(known, page, answer)
    const end = total === state.counted ? state.end : total
    if (total === null || known === null || total >= known) {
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

  return {
    source,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    seen: () => snapshot,
    look: (next) => {
      const isFirst = sight === null
      if (turnAt === 0) turnAt = Date.now()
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
    refresh: () => {
      asked = 0
      turn += 1
      turnAt = Date.now()
      isEndLost = false
      const { first, end } = sight ?? TOP
      const near = [...state.pages].filter(
        ([page]) => page >= pageOf(first) && page <= pageOf(Math.max(first, end - 1)),
      )
      const old = new Set(near.map(([page]) => page))
      change({ pages: new Map(near), old, end: null, failed: false })
      void ask()
      void count()
    },
  }
}
