import type { GridRow } from '../grid/types.ts'
import type { Who } from '../grid/history/history-lines.ts'

// The records of a table that are in the bin, those that were deleted last first (decision 0023, NK-3 §3). It is read
// each time it is opened, and what was read stays where it is until it is closed. It knows no React.

export interface DeletedAsked {
  readonly columns: readonly string[]
  /** Only those that were deleted then, or earlier. */
  readonly until?: string
  readonly offset: number
  readonly limit: number
}
export interface DeletedPage {
  readonly rows: readonly GridRow[]
  readonly hasMore: boolean
}
/** Null: it could not be read. 'busy': the server had no place for the question. */
export type AskDeleted = (asked: DeletedAsked) => Promise<DeletedPage | 'busy' | null>

/** Deleting is the last thing that is written of a record in the bin: who has changed it last has deleted it. */
const [BY, AT] = ['updated_by', 'updated_at'] as const

export interface DeletedRecord {
  readonly row: GridRow
  readonly by: Who
  /** As the server has it. */
  readonly at: string
}

export interface BinSeen {
  readonly rows: readonly DeletedRecord[]
  readonly hasMore: boolean
  readonly isReading: boolean
  /** The last question had no answer. */
  readonly failed: 'busy' | 'unread' | null
}

export interface BinList {
  readonly subscribe: (listener: () => void) => () => void
  readonly seen: () => BinSeen
  /** The next page, and the first one. Asked again after it has failed, too. */
  readonly more: () => void
  /** Whatever is on its way comes too late. */
  readonly stop: () => void
}

export interface BinListOptions {
  readonly ask: AskDeleted
  /** What is said of a record beside its number. */
  readonly columns: readonly string[]
}

const PAGE_ROWS = 50
/** The server is not asked for more of them at once. */
export const MOST_COLUMNS = 200
/** Beside those it takes to come past all that is there already. */
const SPARE_QUESTIONS = 10

const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const deletedOf = (row: GridRow): DeletedRecord => ({
  row,
  by: (row.values[BY] ?? null) as Who,
  at: text(row.values[AT]),
})

/** The end of the thousandth of a second it is written with: the database counts finer. */
function untilOf(at: string): string | undefined {
  const time = Date.parse(at)
  return Number.isNaN(time) ? undefined : new Date(time + 1).toISOString()
}

export function createBinList({ ask, columns: wanted }: BinListOptions): BinList {
  const others = wanted.filter((path) => path !== BY && path !== AT)
  const columns = [...others.slice(0, MOST_COLUMNS - 2), BY, AT]
  let seen: BinSeen = { rows: [], hasMore: true, isReading: false, failed: null }
  let isOver = false
  const listeners = new Set<() => void>()
  const change = (next: Partial<BinSeen>): void => {
    seen = { ...seen, ...next }
    for (const listener of [...listeners]) listener()
  }

  /**
   * It goes on from the time of the last one and not from a place in the list: what is deleted or comes back meanwhile
   * moves every place. Those that are there already are left out. Many may have been deleted at the same time: then it
   * is gone on by their places, each page from the last one of the page before. When that one is not there any more, some
   * have come back and the others stand further ahead: it is begun again.
   */
  async function next(): Promise<Pick<BinSeen, 'rows' | 'hasMore'> | 'busy' | null> {
    const until = untilOf(seen.rows.at(-1)?.at ?? '')
    const known = new Set(seen.rows.map(({ row }) => row.id))
    let last: string | undefined
    let offset = 0
    // Each page comes one short of its length further. When it never ends it is said that it could not be read.
    const most = 2 * Math.ceil(known.size / (PAGE_ROWS - 1)) + SPARE_QUESTIONS
    for (let left = most; left > 0; left -= 1) {
      const page = await ask({
        ...{ columns, offset, limit: PAGE_ROWS },
        ...(until === undefined ? {} : { until }),
      })
      if (isOver || page === null) return null
      if (page === 'busy') return page
      if (last !== undefined && page.rows[0]?.id !== last) {
        ;[last, offset] = [undefined, 0]
        continue
      }
      const fresh = page.rows.filter(({ id }) => !known.has(id))
      if (fresh.length > 0 || !page.hasMore)
        return { rows: [...seen.rows, ...fresh.map(deletedOf)], hasMore: page.hasMore }
      last = page.rows.at(-1)?.id
      offset += page.rows.length - 1
    }
    return null
  }

  async function read(): Promise<void> {
    change({ isReading: true, failed: null })
    const answer = await next()
    if (isOver) return
    if (answer === null) change({ isReading: false, failed: 'unread' })
    else if (answer === 'busy') change({ isReading: false, failed: 'busy' })
    else change({ ...answer, isReading: false })
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    seen: () => seen,
    more: () => {
      if (!seen.isReading && seen.hasMore && !isOver) void read()
    },
    stop: () => {
      isOver = true
    },
  }
}
