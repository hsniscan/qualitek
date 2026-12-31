import { isRenamed } from '@qualitek/engine/records'
import type { Label } from '../types.ts'
import { plainOf, spotKey, type CellSpot } from './cell-spot.ts'
import {
  folded,
  groundsIn,
  isDraft,
  isOpenDraft,
  isSuspended,
  unknownIn,
  type Draft,
} from './drafts.ts'
import { placesSent } from './gone-cells.ts'
import { isLookup, isWhole, listed } from './pending-fate.ts'
import { fresh, type Pending, type PendingCell, type Queue, type Trouble } from './pending.ts'
import type { RefusalCode } from './refusal-text.ts'
import type { WriteView } from './write-state.ts'

// A place of a link ("Root, Welder 1") is written by its number, and somebody may give the number another name, or let
// two places change theirs, while a value waits: it would be saved under the other name, and nobody would be told
// (decision 0031, 6b-5). So a cell with a place goes by itself only as long as that is called what it was called when it
// was typed; otherwise the person is asked. Of any other column a new name means the same column. Plain data and
// functions.

/**
 * By the type of the records and the spot: what the places are called, as a table or a card has said it last. Null: the
 * server has said that it is something else by now, and nobody here has read what.
 */
export type PlaceNames = ReadonlyMap<string, Label | null>
const keyOf = (type: string, spot: CellSpot): string => `${type} ${spotKey(spot)}`

export const withNamesOf = (
  names: PlaceNames,
  { type, names: own = {} }: Pick<WriteView, 'type' | 'names'>,
): PlaceNames =>
  Object.keys(own).length === 0
    ? names
    : new Map([
        // A place this one does not have is asked of the server again: it may be gone.
        ...[...names].filter(([key, name]) => name !== null || !key.startsWith(`${type} `)),
        ...Object.entries(own).map(([key, name]) => [`${type} ${key}`, name] as const),
      ])

/** What the place is called now, where that is not what it was called when this was typed. */
export function renamedTo(
  names: PlaceNames,
  type: string | undefined,
  { spot, heading }: Pick<PendingCell, 'spot' | 'heading'>,
): Label | undefined {
  if (type === undefined || spot.slot === undefined || heading === undefined) return undefined
  const now = names.get(keyOf(type, spot))
  return now && isRenamed(heading, now) ? now : undefined
}
/** One of its places is called something nobody here has read yet: there is nothing to agree to. */
export const isUnread = (
  names: PlaceNames,
  type: string | undefined,
  { cells }: Pick<Pending, 'cells'>,
): boolean => type !== undefined && cells.some(({ spot }) => names.get(keyOf(type, spot)) === null)

const CODE = 'place_renamed'
const ASKED: Trouble = { code: CODE, asks: 'place' }
/** Nothing can be written into the record any more, whatever the place is called. */
const GONE: ReadonlySet<RefusalCode> = new Set(['record_gone', 'forbidden'])
const isAsked = ({ trouble }: Pending): boolean => trouble?.code === CODE

/** What was said before the question is found out anew. */
const goingAgain = (one: Pending): Pending => {
  const again = { ...one, faults: 0, notBefore: 0, clashes: 0 }
  // It may have been written: the same request says so.
  if (one.request !== null) return { ...again, phase: 'sent', tries: 1, trouble: null }
  if (!isWhole(one)) return { ...again, phase: 'listed', trouble: { code: 'left_open' } }
  return { ...again, phase: isLookup(one) ? 'lookup' : 'waiting', tries: 0, trouble: null }
}

const swapped = (queue: Queue, one: Pending, instead: readonly Pending[]): Queue =>
  queue.flatMap((other) => (other === one ? instead : [other]))

export interface PlacesKnown {
  readonly names: PlaceNames
  readonly typeOf: (view: string) => string | undefined
}

/** What the question says at the cells: they have read no other new name (`questionOf`). */
function readIn(one: Pending): ReadonlySet<PendingCell> {
  if (!isDraft(one)) return new Set(one.cells)
  const { fields = [] } = one.trouble ?? {}
  return new Set(fields.flatMap(({ path, index = -1 }) => placesSent(one, path)[index] ?? []))
}
/** "Save it all the same": to the places they were asked about, as those are called now, and to no later name. */
export function agreedToPlaces(
  queue: Queue,
  id: string,
  { names, typeOf }: PlacesKnown,
  now: number,
): Queue {
  const one = queue.find((other) => other.id === id)
  if (one === undefined || !isAsked(one) || !isWhole(one)) return queue
  if (isUnread(names, typeOf(one.view), one)) return queue
  const read = readIn(one)
  const cells = one.cells.map((cell) => {
    const heading = read.has(cell) ? renamedTo(names, typeOf(one.view), cell) : undefined
    return heading === undefined ? cell : { ...cell, heading }
  })
  return swapped(queue, one, [{ ...goingAgain({ ...one, cells }), at: now }])
}

/** They stand beside the row like any cell that is wrong. What is under another text is not sent, and asked later. */
function cameOff(
  queue: Queue,
  one: Draft,
  isMoved: (cell: PendingCell) => boolean,
): { readonly queue: Queue; readonly asked: readonly Pending[] } {
  const unknown = unknownIn(queue, one)
  const apart = one.cells.filter(
    (cell) =>
      isMoved(cell) &&
      plainOf(cell.value) !== '' &&
      !unknown.has(spotKey(cell.spot)) &&
      !isSuspended(queue, one, cell),
  )
  if (apart.length === 0) return { queue, asked: [] }
  const { record, view, at } = one
  const asked = apart.map((cell): Pending => ({
    ...{ ...fresh, id: `${one.id} ${spotKey(cell.spot)}`, kind: 'update', phase: 'listed' },
    ...{ record, view, at, version: null, trouble: ASKED },
    near: groundsIn(one.cells, cell.spot),
    cells: [{ ...cell, bases: [''] }],
  }))
  const row = { ...one, cells: one.cells.filter((cell) => !apart.includes(cell)) }
  return { queue: [...swapped(queue, one, [row]), ...asked], asked }
}

export interface ToldOfPlaces {
  readonly queue: Queue
  readonly names: PlaceNames
  readonly apart: readonly Pending[]
}
/**
 * The server has refused `one` because places in it have another name since it was typed (`place_renamed`), and has
 * written nothing: that is the same question, though the name may not be known here before the table is read again. Null:
 * it was refused for something else.
 */
export function toldOfPlaces(
  given: Queue,
  one: Pending,
  { fields = [] }: Trouble,
  { names, typeOf }: PlacesKnown,
): ToldOfPlaces | null {
  const cells = fields.flatMap(({ code, path, index = -1 }) =>
    code === CODE ? (placesSent(one, path)[index] ?? []) : [],
  )
  const type = typeOf(one.view)
  if (cells.length === 0 || type === undefined) return null
  const unread = cells.filter((cell) => renamedTo(names, type, cell) === undefined)
  const next = new Map([...names, ...unread.map(({ spot }) => [keyOf(type, spot), null] as const)])
  if (!isDraft(one)) return { queue: listed(given, one, ASKED), names: next, apart: [] }
  // The row goes once more with all the rest, by itself.
  const draft = { ...one.draft, wasLeft: true } as const
  const row: Draft = { ...one, ...fresh, draft, phase: 'draft' }
  const { queue, asked } = cameOff(swapped(given, one, [row]), row, (cell) => cells.includes(cell))
  return { queue: folded(queue), names: next, apart: asked }
}

/** Of a row that may be there already nothing is taken out: all of it is asked, at the cells that have changed. */
function questionOf(one: Pending, moved: readonly PendingCell[]): Trouble {
  if (!isDraft(one)) return ASKED
  const fields = moved.map((cell) => {
    const { field } = cell.spot
    return { path: field, code: CODE, index: placesSent(one, field).indexOf(cell) }
  })
  return { code: CODE, fields }
}
const isSameQuestion = ({ fields = [] }: Trouble, { fields: then = [] }: Trouble): boolean =>
  fields.length === then.length &&
  fields.every(({ path, index }, at) => path === then[at]?.path && index === then[at].index)

export interface AskedOfPlaces {
  readonly queue: Queue
  /** Cells that wait beside their new row now. */
  readonly beside: readonly Pending[]
}

/**
 * Whatever would be saved under another name than it was typed under is listed with that question; what was asked and
 * has its name back goes on. `inFlight`: on their way at this moment, what becomes of them only the answer says.
 */
export function askedOfPlaces(
  given: Queue,
  { names, typeOf, inFlight }: PlacesKnown & { readonly inFlight: ReadonlySet<string> },
): AskedOfPlaces {
  let [queue, beside]: [Queue, readonly Pending[]] = [given, []]
  for (const { id } of given) {
    const one = queue.find((other) => other.id === id)
    if (one === undefined || one.phase === 'box' || one.kind === 'revert') continue
    const isMoved = (cell: PendingCell): boolean =>
      cell.isFixed !== true &&
      cell.isPreset !== true &&
      renamedTo(names, typeOf(one.view), cell) !== undefined &&
      // What the row does not say is written nowhere.
      (!isDraft(one) || placesSent(one, cell.spot.field).includes(cell))
    const moved = one.cells.filter(isMoved)
    const question = questionOf(one, moved)
    if (isAsked(one)) {
      if (moved.length === 0 && !isUnread(names, typeOf(one.view), one))
        queue = swapped(queue, one, [goingAgain(one)])
      // They agree to what they read, so another place that has a new name since is asked about as well.
      else if (moved.length > 0 && one.trouble !== null && !isSameQuestion(one.trouble, question))
        queue = swapped(queue, one, [{ ...one, trouble: question }])
    } else if (isOpenDraft(one)) {
      const off = cameOff(queue, one, isMoved)
      queue = off.queue
      beside = [...beside, ...off.asked]
    } else if (moved.length > 0 && !inFlight.has(id)) {
      if (one.phase !== 'listed')
        queue = listed(queue, one, question, { isUnsure: one.phase === 'sent' })
      else if (!GONE.has(one.trouble?.code ?? 'forbidden') && canGo(one))
        queue = swapped(queue, one, [{ ...one, trouble: question }])
    }
  }
  return { queue, beside }
}
/** A text that could not be read has to be typed anew all the same. */
const canGo = (one: Pending): boolean => isWhole(one) || one.trouble?.code === 'left_open'
