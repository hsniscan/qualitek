import type { CardLayout } from '../api/card-schemas.ts'
import type { CellContext } from '../grid/cell-value.ts'
import type { AskCell } from '../grid/write/cell-names.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { WriteKit } from '../grid/write/kit.ts'
import { cardViewId } from '../grid/write/view-id.ts'
import type { WriteStore } from '../grid/write/write-store.ts'
import { writtenColumns } from './card-columns.ts'
import type { CardAt, CardReader } from './card-reader.ts'

/**
 * Between the cards before a table and the queue of its project (decision 0032, "7b'nin tarifi"): the records of each
 * type are a view of their own. It goes with the reading of the table it was made for.
 */
export interface CardWriting {
  readonly store: WriteStore
  /** What the values of the type are written with; made once. Not while something is drawn: it tells the queue. */
  readonly cellsOf: (layout: CardLayout) => CellWrites
  /** Of the record as the queue knows it, in whichever view it was written; null: it does not. */
  readonly versionOf: (at: CardAt) => number | null
  /** The table is taken away: a text that is still in a box is listed. */
  readonly stop: () => void
}

export interface CardWritingOptions extends Pick<CellContext, 't' | 'locale'> {
  readonly kit: WriteKit
  readonly store: WriteStore
  readonly reader: CardReader
  /** The table the card stands before. */
  readonly table: string
  /** Of the project. */
  readonly timeZone: string
}

const never = <T>(): Promise<T> => new Promise(() => undefined)

export function createCardWriting(options: CardWritingOptions): CardWriting {
  const { kit, store, reader, table, timeZone, t, locale } = options
  const made = new Map<string, CellWrites>()
  let isOver = false
  let newest: symbol | null = null

  /** As the table asks (modules/table-source.ts), of the type of the record. */
  const askFor =
    (type: string): AskCell =>
    async (asked) => {
      const me = Symbol('options')
      // Only a list puts out the one before: a name that is missing is asked for beside what is typed.
      const isList = 'search' in asked
      if (isList) newest = me
      const isWanted = (): boolean => !isOver && (!isList || newest === me)
      const answer = await reader.options(type, asked, isWanted)
      if (answer === null) return never()
      if (answer.kind === 'outdated') {
        reader.onOutdated()
        return never()
      }
      if (answer.kind !== 'read') return null
      const { options: found, hasMore, describe } = answer.data
      return { options: found, hasMore, ...(describe === undefined ? {} : { describe }) }
    }

  return {
    store,
    cellsOf: (layout) => {
      const { type, lists } = layout
      const before = made.get(type)
      if (before !== undefined) return before
      const columns = writtenColumns(layout)
      const cells = kit.createCellWrites({
        ...{ store, columns, parts: kit.parts, ask: askFor(type) },
        context: { t, locale, lists },
        view: {
          ...{ id: cardViewId(table, type), type, columns: columns.map(({ path }) => path) },
          spots: columns.flatMap((column) => kit.spotOf(column) ?? []),
        },
        today: () => kit.dayIn(timeZone, new Date()),
      })
      made.set(type, cells)
      return cells
    },
    versionOf: ({ type, id }) => store.seen().known(id, cardViewId(table, type))?.version ?? null,
    stop: () => {
      isOver = true
      for (const cells of made.values()) cells.leave()
    },
  }
}

/** How often something was saved in the cards before the table, as far as the queue still tells. */
export const savedInCards = (store: WriteStore | undefined, table: string): string =>
  store?.seen().saved.findLast(({ view = '' }) => view.startsWith(cardViewId(table, '')))
    ?.operation ?? ''
