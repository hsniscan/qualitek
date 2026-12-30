import { namesAt } from './cell-names.ts'
import { plainOf, spotKey, type CellSpot } from './cell-spot.ts'
import type { Lookup } from './lookup.ts'
import type { NewCell, Pending, Queue } from './pending.ts'
import type { CellValue } from './read-cell.ts'

// What a linked record gives to a new row (decision 0024, section 5.1): the area of the drawing is that of its weld.
// The definition says which cell begins with which field of it; the answer that says which record is meant brings the
// values, and the row goes no sooner than they stand in it. Plain data and functions.

/** Of a link: a cell of the row that begins with a value of the linked record. */
export interface GivenSpot {
  readonly spot: CellSpot
  /** The field of that record. */
  readonly from: string
  /** Of a cell that names a record, a company or a person. */
  readonly look?: Pick<Lookup, 'path' | 'of'> | undefined
  /** Of a cell with options: those that can be chosen. */
  readonly open?: readonly string[] | undefined
}
export interface GivenValue {
  readonly value: CellValue
  /** What it is called. Never kept. */
  readonly shown?: string | undefined
}
/** By the fields of the linked record; one that has nothing there, or nothing this person sees, is left out. */
export type Gives = Readonly<Record<string, GivenValue>>

const isPlain = (value: unknown): value is CellValue =>
  value !== null &&
  (typeof value !== 'object' || Array.isArray(value) || ('from' in value && 'to' in value))

/** As the server has it beside the id of the record; nothing said: it gives nothing. */
export const givesOf = (values: Readonly<Record<string, unknown>> = {}): Gives =>
  Object.fromEntries(
    Object.entries(values).flatMap(([from, value]): [string, GivenValue][] => {
      const [one] = namesAt(values, { field: from })
      if (one !== undefined) return [[from, { value: one.id, shown: one.name }]]
      return isPlain(value) ? [[from, { value }]] : []
    }),
  )

const isUnder = (queue: Queue, record: string): boolean =>
  queue.some((one) => one.draft !== undefined && one.record === record)
/** Only a row under the table is given anything: once it is saved, another drawing in it changes nothing beside it. */
export const isGiven = (queue: Queue, one: Pending, spot: CellSpot): boolean =>
  spot.gives !== undefined && (one.empties !== undefined || isUnder(queue, one.record))

/** A linked record may give the cell something, and nobody knows yet what: empty as it looks, that is no value. */
export const isAwaited = (queue: Queue, record: string, key: string): boolean =>
  queue.some(
    (one) =>
      one.record === record &&
      one.phase === 'lookup' &&
      one.cells.some(
        ({ spot }) =>
          isGiven(queue, one, spot) && spot.gives?.some((given) => spotKey(given.spot) === key),
      ),
  )

const isIds = (value: CellValue | null): value is readonly string[] => Array.isArray(value)
/** Without the options that cannot be chosen any more; null: nothing is left. `open` undefined: it has none. */
export function openOnly(
  value: CellValue | null,
  open: readonly string[] | undefined,
): CellValue | null {
  if (open === undefined) return value
  if (typeof value === 'string') return open.includes(value) ? value : null
  if (!isIds(value)) return value
  const left = value.filter((id) => open.includes(id))
  return left.length === 0 ? null : left
}

/** The record has an option there that is turned off: the cell stays empty, and the person chooses (decision 179). */
export function givesClosed(cell: NewCell, key: string): boolean {
  const given = cell.spot.gives?.find(({ spot }) => spotKey(spot) === key)
  const found = given === undefined ? undefined : cell.look?.parts[0]?.gives?.[given.from]
  if (given === undefined || found === undefined || plainOf(found.value) === '') return false
  return openOnly(found.value, given.open) === null
}

/** What the record in `cell` gives to the spot; null: nothing, or it is not known. */
export function givenTo(cell: NewCell, key: string): NewCell | null {
  const given = cell.spot.gives?.find(({ spot }) => spotKey(spot) === key)
  const found = given === undefined ? undefined : cell.look?.parts[0]?.gives?.[given.from]
  if (given === undefined || found === undefined || plainOf(found.value) === '') return null
  const { spot, look, open } = given
  const { shown } = found
  const value = openOnly(found.value, open)
  if (value === null) return null
  if (look === undefined)
    return { spot, value, text: typeof value === 'object' ? '' : String(value) }
  const parts = [{ text: '', id: typeof value === 'string' ? value : '' }]
  return {
    ...{ spot, value, text: '', look: { ...look, parts, isChosen: true } },
    ...(shown === undefined ? {} : { shown }),
  }
}

/** This person has changed the record: what it gave is asked for again with the next row. */
export const withoutGiven = <C extends NewCell>(
  cells: readonly C[],
  changed: ReadonlySet<string>,
): readonly C[] =>
  cells.map((cell) => {
    const [part, ...more] = cell.look?.parts ?? []
    if (cell.look === undefined || part === undefined) return cell
    const { gives, ...rest } = part
    if (gives === undefined || !changed.has(part.id ?? '')) return cell
    return { ...cell, look: { ...cell.look, parts: [rest, ...more] } }
  })
