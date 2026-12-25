import { cleanText, foldKey } from '@qualitek/engine/records'
import type { Locale } from '../../messages.ts'
import type { CellOpens, GridColumn } from '../types.ts'
import type { ChosenName } from './cell-names.ts'
import { spotKey, type CellSpot } from './cell-spot.ts'
import type { Beside } from './lookup.ts'
import { readCell } from './read-cell.ts'

// Numbers that no record has yet and that can be opened from the table they were typed into (decision 0024, sections
// 10.1 and 10.2). No kind of question of its own: the cells stay as they are in the queue, and what is asked follows
// from them and from what the server says of the column. All that wait for one number are asked about once.

/** A record that could be opened: what is typed in the cells that wait for it, and what it would stand on. */
export interface MissingRecord {
  /** The same for all that wait for it. */
  readonly key: string
  readonly column: GridColumn
  readonly spot: CellSpot
  readonly opens: CellOpens
  /** As it is written into the record. */
  readonly number: string
  /** The record it stands on; null: it stands on none. */
  readonly ground: ChosenName | null
  /** As the server is asked. */
  readonly beside: Beside
}

/** A cell that waits for one. */
export interface Waiting {
  /** The write. */
  readonly id: string
  readonly record: string
  readonly path: string
}
export interface MissingWaited extends MissingRecord {
  readonly waiting: readonly Waiting[]
  /** So many rows. */
  readonly rows: number
}

/** "ISO-1/SP-03" typed beside ISO-1 is its SP-03; beside another one nobody knows what is meant. */
export function numberIn(text: string, ground: ChosenName | null): string | null {
  const at = ground === null ? -1 : text.lastIndexOf('/')
  if (ground === null || at === -1) return text
  return foldKey(text.slice(0, at).trim()) === foldKey(ground.name) ? text.slice(at + 1) : null
}

const folded = (text: string): string => foldKey(cleanText(text).replace(/ {2,}/gu, ' '))
export const isSameText = (one: string, other: string): boolean => folded(one) === folded(other)
/** Whether a text of such a cell, typed beside the same record, means this number. */
export function isMeant({ number, ground }: MissingRecord, text: string): boolean {
  const own = numberIn(text, ground)
  return own !== null && isSameText(own, number)
}

export interface TypedNumber {
  readonly column: GridColumn
  readonly spot: CellSpot
  readonly text: string
  readonly beside: Beside
  /** What the records are called that the row names there. */
  readonly nameOf: (field: string) => string | null
}

/** Null: from this cell nothing is opened with that text. */
export function missingRecord(
  { column, spot, text, beside, nameOf }: TypedNumber,
  locale: Locale,
): MissingRecord | null {
  const opens = column.write?.opens
  if (opens === undefined) return null
  const grounds = Object.entries(beside)
  const [first] = grounds
  const ground = opens.on === undefined || first === undefined ? null : groundOf(first, nameOf)
  // Of two nobody knows on which it stands.
  const isOne = new Set(grounds.map(([, id]) => id)).size === 1
  if (opens.on !== undefined && (ground === null || !isOne)) return null
  const own = numberIn(text, ground)
  if (own === null) return null
  const read = readCell(own, opens.number.rule, { locale, today: '' })
  if (read.kind !== 'value' || typeof read.value !== 'string') return null
  const number = read.value
  return {
    ...{ column, spot, opens, number, ground, beside },
    key: JSON.stringify([opens.type, spotKey(spot), ground?.id ?? null, foldKey(number)]),
  }
}

function groundOf(
  [field, id]: readonly [string, string],
  nameOf: TypedNumber['nameOf'],
): ChosenName | null {
  const name = nameOf(field)
  return name === null ? null : { id, name }
}

/** Each number once, in the order it was typed. */
export function gathered(
  all: readonly (Waiting & { readonly missing: MissingRecord })[],
): readonly MissingWaited[] {
  const keys = [...new Set(all.map(({ missing }) => missing.key))]
  return keys.flatMap((key) => {
    const own = all.filter(({ missing }) => missing.key === key)
    const [first] = own
    if (first === undefined) return []
    return [
      {
        ...first.missing,
        waiting: own.map(({ id, record, path }) => ({ id, record, path })),
        rows: new Set(own.map(({ record }) => record)).size,
      },
    ]
  })
}
