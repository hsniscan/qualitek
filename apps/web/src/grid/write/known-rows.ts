import { valueAt, withValueAt, type CellSpot } from './cell-spot.ts'
import type { ReadRow } from './pending.ts'
import { marksFrom, pathOf } from '../marks/marks.ts'
import { isOnPage } from './view-id.ts'

// The records something was typed into, as they were read last (decision 0024, section 4). An answer that
// comes late does not undo what a later one has shown. Each table has its own row of a record: it has
// other columns, and may have been read at another time.

export interface KnownRow extends ReadRow {
  /** When it was asked for, counted: of two answers with the same version the later question is right. */
  readonly asked: number
}
/** By record and table. */
export type KnownRows = ReadonlyMap<string, KnownRow>

const rowKey = (id: string, view: string): string => `${id}|${view}`
export const knownIn = (rows: KnownRows, id: string, view: string): KnownRow | undefined =>
  rows.get(rowKey(id, view))

/** The number of a linked record and what is read through a link change without a new version. */
const isNewer = (row: KnownRow, before: KnownRow | undefined): boolean =>
  before === undefined ||
  row.version > before.version ||
  (row.version === before.version && row.asked >= before.asked)

/** The cells of each table that can be written. */
export type Tables = ReadonlyMap<string, { readonly spots: readonly CellSpot[] }>

/**
 * A row with what a newer one of another table says of its cells: what was written there would look lost
 * here. A field that the table does not have, or that is closed, is not told to it.
 */
function broughtUp<R extends ReadRow>(row: R, newer: ReadRow, tables: Tables): R {
  const spots = (tables.get(row.view)?.spots ?? []).filter(
    (spot) => valueAt(newer.values, spot) !== undefined && valueAt(row.values, spot) !== undefined,
  )
  const next = spots.reduce(
    (all, spot) => withValueAt(all, spot, valueAt(newer.values, spot)),
    row.values,
  )
  return { ...row, values: next, ...marksFrom(row, newer, spots.map(pathOf)) }
}

const NO_MARKS = { texts: undefined, doubts: undefined, approved: undefined }

/** Not a table: rows of which only what this person has written is known. */
const OWN = ''

/**
 * The rights changed while it was on its way: the rest of the answer is not to be shown, but a list may
 * come that was read before it was written. Not of links: those come with the names of other records.
 */
export function withOwn(rows: KnownRows, row: KnownRow, spots: readonly CellSpot[]): KnownRows {
  const values = spots.reduce(
    (all, spot) => {
      const told = valueAt(row.values, spot)
      return spot.link === true || told === undefined ? all : withValueAt(all, spot, told)
    },
    knownIn(rows, row.id, OWN)?.values ?? {},
  )
  return withRow(rows, { ...row, ...NO_MARKS, view: OWN, values })
}

/** A row of a list, when other tables have newer ones: the list was read before that. */
export const asNewest = (rows: KnownRows, row: ReadRow, tables: Tables): ReadRow =>
  [OWN, ...tables.keys()]
    .flatMap((view) => knownIn(rows, row.id, view) ?? [])
    .filter(({ version }) => version > row.version)
    .toSorted((a, b) => a.version - b.version)
    .reduce((next, newer) => broughtUp(next, newer, tables), row)

/** The highest any view knows of it. */
export const newestVersion = (rows: KnownRows, id: string, tables: Tables): number =>
  Math.max(0, ...[...tables.keys()].map((view) => knownIn(rows, id, view)?.version ?? 0))

/**
 * The record as a view that does not know it can tell it: as another one on the same page has it, of the same type. It is
 * read with the columns of the one that asks, and a column that the other has not is not told.
 */
export const knownBeside = (
  rows: KnownRows,
  id: string,
  view: string,
  tables: ReadonlyMap<string, { readonly type: string }>,
): KnownRow | undefined =>
  [...tables]
    .filter(([other, { type }]) => isOnPage(other, view) && type === tables.get(view)?.type)
    .flatMap(([other]) => knownIn(rows, id, other) ?? [])
    .toSorted((a, b) => a.version - b.version)
    .at(-1)

export const withRow = (rows: KnownRows, row: KnownRow): KnownRows =>
  isNewer(row, knownIn(rows, row.id, row.view))
    ? new Map([...rows, [rowKey(row.id, row.view), row]])
    : rows

export interface WrittenRow {
  /** As the answer has it. */
  readonly row: ReadRow
  /** The version it was written over. */
  readonly over: number
  /** When it was asked for, and when its answer came. */
  readonly turn: number
  readonly end: number
}

/** The same record in the tables that have an older row of it. */
export function inTables(
  rows: KnownRows,
  { row, over, turn, end }: WrittenRow,
  tables: Tables,
): KnownRows {
  const written = (known: KnownRow): KnownRow => {
    if (known.id !== row.id || known.view === OWN || known.version >= row.version) return known
    const next = broughtUp(known, row, tables)
    // When somebody else was between, the rest of the row is still as old as it was.
    return known.version === over && row.version === over + 1
      ? { ...next, key: row.key ?? known.key, version: row.version, asked: turn }
      : { ...next, asked: end }
  }
  return new Map([...rows].map(([key, known]) => [key, written(known)]))
}

/** Somebody else has changed the record while this person was typing into it. */
export interface Meanwhile {
  readonly before: ReadRow
  readonly now: ReadRow
  /** What this person wrote meanwhile is no news to them. */
  readonly mine: readonly CellSpot[]
}

/** Undefined: nothing was changed, or nobody can say what. */
export function meanwhile(
  before: ReadRow | undefined,
  now: ReadRow,
  said: Meanwhile | undefined,
  mine: readonly CellSpot[],
): Meanwhile | undefined {
  if (before === undefined || now.version <= before.version) return said
  const isSame = said?.now.view === now.view && said.now.version === before.version
  if (!isSame) return { before, now, mine }
  return { before: said.before, now, mine: [...said.mine, ...mine] }
}
