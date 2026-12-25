import type { Locale } from '../../messages.ts'
import type { GridColumn, GridRow } from '../types.ts'
import { namesAt, typedName, type ChosenName, type rowGrounds } from './cell-names.ts'
import { spotKey, type CellSpot } from './cell-spot.ts'
import {
  gathered,
  isMeant,
  isSameText,
  missingRecord,
  type MissingRecord,
  type MissingWaited,
} from './openings.ts'
import type { Linking } from './sought.ts'
import type { WriteView } from './write-state.ts'
import type { WriteStore } from './write-store.ts'
import type { DrawnCell, Problem, WritesSeen } from './writes-seen.ts'

// Between the cells of one table and the numbers no record has (decision 0024, section 10): which of its cells are
// asked about, for which rows, and what is looked up again for them.

export interface MissingCells {
  /** Numbers no record has and that this person can open one with, each with all that wait for it. */
  readonly missing: () => readonly MissingWaited[]
  /** Of a cell with this text, as its row is now; null: nothing is opened with it. */
  readonly missingIn: (row: GridRow, column: GridColumn, text: string) => MissingRecord | null
  /** The same of what was typed there and not found. */
  readonly missingOf: (
    record: string,
    column: GridColumn,
    cell: Pick<DrawnCell, 'text' | 'notFound'>,
  ) => MissingRecord | null
  /** The company all of these rows are of; null: of several, or nobody can say. */
  readonly companyOf: (records: readonly string[]) => ChosenName | null
  /** There may be a record with the number by now: all that wait for it are looked up again, or get `chosen`. */
  readonly seek: (
    missing: MissingRecord,
    how: Linking['how'],
    more?: { readonly chosen?: ChosenName; readonly unused?: Linking['unused'] },
  ) => void
  /** The same of a cell from which this person opens nothing: another one may have. */
  readonly seekAgain: (problem: Problem, cell: DrawnCell, column: GridColumn) => void
}

export interface MissingCellsOptions {
  readonly store: WriteStore
  readonly view: WriteView
  readonly columns: readonly GridColumn[]
  readonly locale: Locale
  readonly spotOf: (column: GridColumn) => CellSpot | null
  readonly unnamed: string
  readonly beside: (row: GridRow, column: GridColumn) => ReturnType<typeof rowGrounds>
  /** Of the record as it was read last. */
  readonly valuesOf: (record: string) => GridRow['values']
}

export function missingCells(options: MissingCellsOptions): MissingCells {
  const { store, view, columns, locale, spotOf, unnamed, beside, valuesOf } = options
  const columnAt = (spot: CellSpot): GridColumn | undefined =>
    columns.find((column) => {
      const own = spotOf(column)
      return own !== null && spotKey(own) === spotKey(spot)
    })
  // Whose the row is; of several companies in it only one that says who sees the record is known to be that.
  const companies = columns.filter(({ type, write }) => type === 'party' && write !== undefined)
  const owner =
    companies.find(({ write }) => write?.shares === true) ??
    (companies.length === 1 ? companies[0] : undefined)

  /** What stands in the spot by name, typed or read; null: nothing, or nobody can say. */
  function standsAt(record: string, spot: CellSpot): ChosenName | null {
    const cell = store.seen().cellAt(record, spot)
    if (cell === undefined) return namesAt(valuesOf(record), spot)[0] ?? null
    const isKnown = cell.state !== 'refused' && cell.state !== 'asked'
    return isKnown && typeof cell.value === 'string'
      ? { id: cell.value, name: typedName(cell, unnamed) }
      : null
  }

  const missingOf: MissingCells['missingOf'] = (record, column, { text, notFound }) => {
    const spot = spotOf(column)
    if (spot === null || notFound?.isStill !== true) return null
    const nameOf = (field: string): string | null => standsAt(record, { field })?.name ?? null
    const { beside: grounds } = notFound
    const found = missingRecord({ column, spot, text, beside: grounds, nameOf }, locale)
    return found === null || store.seen().unopened.has(found.key) ? null : found
  }

  let last: { readonly seen: WritesSeen; readonly all: readonly MissingWaited[] } | null = null
  const missing: MissingCells['missing'] = () => {
    const seen = store.seen()
    if (last?.seen === seen) return last.all
    const waiting = seen.problems
      .filter(({ type }) => type === view.type)
      .flatMap(({ id, record, cells }) =>
        cells.flatMap((cell) => {
          const column = cell.notFound === undefined ? undefined : columnAt(cell.spot)
          const found = column === undefined ? null : missingOf(record, column, cell)
          return found === null ? [] : [{ id, record, path: found.column.path, missing: found }]
        }),
      )
    last = { seen, all: gathered(waiting) }
    return last.all
  }

  return {
    missing,
    missingOf,
    missingIn: (row, column, text) => {
      const others = beside(row, column)
      if (others === 'waits') return null
      return missingOf(row.id, column, { text, notFound: { beside: others, isStill: true } })
    },
    companyOf: (records) => {
      const spot = owner === undefined ? null : spotOf(owner)
      const [first, ...others] = records.map((one) => (spot === null ? null : standsAt(one, spot)))
      return first !== undefined && others.every((one) => one?.id === first?.id) ? first : null
    },
    seek: (found, how, { chosen, unused = [] } = {}) => {
      const { spot, beside: grounds, opens, number } = found
      store.seek(
        {
          ...{ type: view.type, spot, beside: grounds, isSame: (text) => isMeant(found, text) },
          ...(chosen === undefined ? {} : { chosen: { id: chosen.id, name: chosen.name } }),
        },
        { view: view.id, how, number: chosen?.name ?? number, label: opens.label, unused },
      )
    },
    seekAgain: ({ id, type }, { text, notFound }, column) => {
      const spot = spotOf(column)
      // The row has changed, or its table is another one: only this row is meant, as it is now.
      if (spot === null || type !== view.type || notFound?.isStill !== true) {
        store.retry(id)
        return
      }
      const { beside: grounds } = notFound
      store.seek(
        { type, spot, beside: grounds, isSame: (other) => isSameText(other, text) },
        { view: view.id, how: 'again', number: text.trim(), label: column.name, unused: [] },
      )
    },
  }
}
