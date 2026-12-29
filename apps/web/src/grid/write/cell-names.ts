import { foldKey } from '@qualitek/engine/records'
import type { FieldOptions, OptionsAsked } from '../../api/records-client.ts'
import type { GridColumn, GridRow } from '../types.ts'
import { linksAt, valueAt, type CellSpot } from './cell-spot.ts'
import type { Gives } from './given.ts'
import type { LookedUp, Lookup, LookupPart } from './lookup.ts'
import type { PendingCell } from './pending.ts'
import type { DrawnCell, WritesSeen } from './writes-seen.ts'

// Cells that name a record, a company or a person (decision 0024, section 3): what is written in them, what a
// text in them is made of, and beside what their list is asked for. No type of record is known here.

const LOOKED_UP: ReadonlySet<string> = new Set(['link', 'party', 'user'] satisfies LookedUp[])
export const isNamed = ({ type }: Pick<GridColumn, 'type'>): boolean => LOOKED_UP.has(type)

/** Chosen from a list, with the name it had there. */
export interface ChosenName {
  readonly id: string
  readonly name: string
  /** Of a company: others see the record with it. */
  readonly shares?: true | undefined
  /** Of a record of the list: what it gives to a new row (given.ts). */
  readonly gives?: Gives | undefined
}
export const isChosenName = (value: unknown): value is ChosenName =>
  typeof value === 'object' && value !== null && 'id' in value

const textIn = (value: unknown, name: string): string | null => {
  if (typeof value !== 'object' || value === null) return null
  const text: unknown = (value as Readonly<Record<string, unknown>>)[name]
  return typeof text === 'string' ? text : null
}
/** What stands in the spot, by name; one that this person is not told is left out. */
export function namesAt(values: GridRow['values'], spot: CellSpot): readonly ChosenName[] {
  const value = valueAt(values, spot)
  const items = (value as { readonly items?: unknown } | null | undefined)?.items
  const all: readonly unknown[] = Array.isArray(items) ? items : [value]
  return all.flatMap((one) => {
    const id = textIn(one, 'id')
    const name = textIn(one, 'label') ?? textIn(one, 'key') ?? textIn(one, 'name')
    return id === null || name === null ? [] : [{ id, name }]
  })
}

/** Between the names in a cell with several; a list of a worksheet has them so too. */
export const SEVERAL = '; '
export const partsOf = (text: string): readonly string[] =>
  text
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part !== '')

/** The texts, and of those that stand there or were chosen just now whom they mean. */
export function lookupParts(
  texts: readonly string[],
  known: readonly ChosenName[],
): readonly LookupPart[] {
  let left = known
  return texts.map((text) => {
    // Two may have the same name: each is meant once.
    const one = left.find(({ name }) => foldKey(name) === foldKey(text))
    left = left.filter((other) => other !== one)
    return one === undefined ? { text } : { text, id: one.id }
  })
}

/** As much as the server reads, and what it can keep: one that is refused there takes the others along. */
const LONGEST = 1000
export const isAskable = (text: string): boolean =>
  text.length <= LONGEST && !text.includes('\0') && text.isWellFormed()

export const lookupOf = (
  { path, type }: Pick<GridColumn, 'path' | 'type'>,
  parts: readonly LookupPart[],
): Lookup => ({ path, of: type as LookedUp, parts })

type Named = Pick<DrawnCell, 'text' | 'shown' | 'value' | 'isChosen'>

/**
 * What is written in a cell for as long as what was typed there waits: `unnamed` after the name was let go. Of one that
 * was chosen never the text: that may be the number of another one.
 */
export const typedName = ({ text, shown, value, isChosen }: Named, unnamed: string): string => {
  const name = shown ?? (isChosen === true ? unnamed : text.trim())
  return name === '' && value !== null ? unnamed : name
}

/** The same in the form in which the server sends a name: a cell that waits looks like any other. */
export function drawnName({ link, slot }: CellSpot, cell: Named, unnamed: string): unknown {
  const isEmpty = cell.value === null
  const label = typedName(cell, unnamed)
  if (link !== true) return isEmpty ? null : { id: '', name: label }
  const item = { id: '', key: label, label, ...(slot === undefined ? {} : { slot }) }
  return { items: isEmpty ? [] : [item], hasHidden: false }
}

type Item = { readonly id?: unknown; readonly key?: unknown; readonly label?: unknown }
/** What one write makes of the links that stand there. */
function linksAfter(
  items: readonly Item[],
  { value, look, links = [], isChange }: PendingCell,
): readonly Item[] {
  const parts = value === null ? [] : (look?.parts ?? [])
  const known = new Map(items.map((one) => [one.id, one]))
  const drawn = ({ id = '', text }: LookupPart): Item =>
    known.get(id) ?? { ...{ id, key: text, label: text } }
  if (isChange !== true) return parts.map(drawn)
  const [stood, meant] = [links, parts].map((all) => new Set<unknown>(all.map(({ id }) => id)))
  const stay = items.filter(({ id }) => stood?.has(id) !== true || meant?.has(id) === true)
  // One that was typed and is not looked up yet may have been linked by somebody else since: it stands there once.
  const isNamedThere = (text: string): boolean =>
    stay.some(({ key, label }) =>
      [key, label].some((name) => typeof name === 'string' && foldKey(name) === foldKey(text)),
    )
  const come = parts.filter(({ id, text }) =>
    id === undefined ? !isNamedThere(text) : stood?.has(id) !== true && !known.has(id),
  )
  return [...stay, ...come.map(drawn)]
}
/**
 * Of a cell that names several: each of them, with what this person has typed there and is not saved, one after the
 * other. A change of a list is done to what stands there by now: somebody else may have linked another one since.
 */
export function drawnLinks(value: unknown, typed: readonly PendingCell[]): unknown {
  const stands = value as { readonly items?: readonly Item[] } | undefined
  return { ...stands, items: typed.reduce(linksAfter, stands?.items ?? []) }
}

/** What was typed there stands in the row, also where only the row was refused by it. */
export const isInRow = ({ state, isOfRow }: Pick<DrawnCell, 'state' | 'isOfRow'>): boolean =>
  isOfRow === true || (state !== 'refused' && state !== 'asked')

/**
 * The records beside which one of the cell is looked for, by the fields of their links; `waits`: what is typed
 * there is not known yet, or has to be put right first.
 */
export function rowGrounds(
  { within = [] }: CellSpot,
  row: Pick<GridRow, 'id' | 'values'>,
  seen: Pick<WritesSeen, 'cellAt' | 'isUndoing'>,
): Readonly<Record<string, string>> | 'waits' {
  const found = within.map((field): readonly [string, string | null | undefined] => {
    if (seen.isUndoing(row.id, { field })) return [field, undefined]
    const typed = seen.cellAt(row.id, { field })
    if (typed === undefined) return [field, linksAt(row.values, { field })[0]?.id ?? null]
    if (!isInRow(typed) || (typed.value !== null && typeof typed.value !== 'string'))
      return [field, undefined]
    return [field, typed.value]
  })
  if (found.some(([, id]) => id === undefined)) return 'waits'
  return Object.fromEntries(found.flatMap(([field, id]) => (id == null ? [] : [[field, id]])))
}

/** What the list of a cell shows. */
export type CellOptions = Pick<FieldOptions, 'options' | 'hasMore' | 'describe'>
export type CellOption = CellOptions['options'][number]
/** Null: it could not be read. One that nobody waits for any more never answers. */
export type AskCell = (asked: OptionsAsked) => Promise<CellOptions | null>

/** The one that was chosen last in this column stands first: of two with one number it is mostly meant again. */
export function withLast(found: CellOptions, last: string | undefined): CellOptions {
  const first = found.options.filter(({ id }) => id === last)
  if (first.length === 0) return found
  return { ...found, options: [...first, ...found.options.filter(({ id }) => id !== last)] }
}
