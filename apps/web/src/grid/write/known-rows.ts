import type { CellSpot } from './cell-spot.ts'
import type { ReadRow } from './pending.ts'

// The records something was typed into, as they were read last (decision 0024, section 4). An answer that
// comes late does not undo what a later one has shown.

export interface KnownRow extends ReadRow {
  /** When it was asked for, counted: of two answers with the same version the later question is right. */
  readonly asked: number
}
export type KnownRows = ReadonlyMap<string, KnownRow>

/** The number of a linked record and what is read through a link change without a new version. */
const isNewer = (row: KnownRow, before: KnownRow | undefined): boolean =>
  before === undefined ||
  row.version > before.version ||
  (row.version === before.version && row.asked >= before.asked)

export const withRow = (rows: KnownRows, row: KnownRow): KnownRows =>
  isNewer(row, rows.get(row.id)) ? new Map([...rows, [row.id, row]]) : rows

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
  if (before === undefined || before.view !== now.view || now.version <= before.version) return said
  const isSame = said?.now.view === before.view && said.now.version === before.version
  if (!isSame) return { before, now, mine }
  return { before: said.before, now, mine: [...said.mine, ...mine] }
}
