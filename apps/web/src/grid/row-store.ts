import {
  nextPage,
  PAGE_ROWS,
  pageOf,
  placeOf,
  rowIn,
  totalAfter,
  withPage,
  type Pages,
  type Sight,
} from './pages.ts'
import type { GridRow, RowSource } from './types.ts'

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
  /** These are the rows of the list before; the first ones of this list are on their way. */
  readonly stale: boolean
  readonly failed: boolean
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
  readonly failed: boolean
}

const EMPTY: State = { pages: new Map(), old: new Set(), counted: null, end: null, failed: false }
/**
 * Requests for what is on screen now. It never takes as many; but a list that kept giving one record
 * in two pages would have each of them read again for ever.
 */
const MOST_AT_ONCE = 12
const TOP: Sight = { first: 0, end: 1, way: 1 }

/** `before`: what stays on screen until the first rows of this list are there. */
export function createRowStore(source: RowSource, before?: RowsSeen): RowStore {
  let state = EMPTY
  let sight: Sight | null = null
  let asking = false
  let asked = 0
  let snapshot = seenOf(state)
  const listeners = new Set<() => void>()

  function seenOf({ pages, counted, end, failed }: State): RowsSeen {
    if (pages.size === 0 && before !== undefined) return { ...before, stale: true, failed }
    const read = Math.max(0, ...[...pages].map(([page, rows]) => page * PAGE_ROWS + rows.length))
    return {
      total:
        end ??
        (typeof counted === 'number' ? Math.max(counted, read) : read + (pages.size === 0 ? 0 : 1)),
      counted,
      rowAt: (row) => rowIn(pages, row),
      placeOf: (id) => placeOf(pages, id),
      stale: false,
      failed,
    }
  }

  function change(next: Partial<State>): void {
    state = { ...state, ...next }
    snapshot = seenOf(state)
    for (const listener of [...listeners]) listener()
  }

  const isRead = (page: number): boolean => state.pages.has(page) && !state.old.has(page)

  function wanted(): number | null {
    if (sight === null || state.failed || asked >= MOST_AT_ONCE) return null
    // Nothing is known of the list yet: it begins at the top, wherever the one before was left.
    if (state.pages.size === 0) return 0
    return nextPage(isRead, sight, snapshot.total)
  }

  async function ask(): Promise<void> {
    const page = asking ? null : wanted()
    if (page === null) return
    asking = true
    asked += 1
    const answer = await source.rows({ offset: page * PAGE_ROWS, limit: PAGE_ROWS })
    asking = false
    if (answer === null) {
      change({ failed: true })
      return
    }
    const pages = withPage(state.pages, page, answer, sight ?? TOP)
    const old = new Set([...state.old].filter((other) => other !== page && pages.has(other)))
    const known = state.end ?? (state.counted === false ? null : state.counted)
    const total = totalAfter(known, page, answer)
    change({ pages, old, end: total === state.counted ? state.end : total })
    void ask()
  }

  async function count(): Promise<void> {
    const counted = await source.count()
    // A page that was read since has said where the list ends.
    change({ counted: counted ?? false })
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
      const { first, end } = sight ?? TOP
      const near = [...state.pages].filter(
        ([page]) => page >= pageOf(first) && page <= pageOf(Math.max(first, end - 1)),
      )
      change({ pages: new Map(near), old: new Set(near.map(([page]) => page)), end: null })
      void ask()
      void count()
    },
  }
}
