import type { Label } from '../types.ts'
import { plainOf, spotKey, type CellSpot } from './cell-spot.ts'
import { groundsIn, isDraft, isOpenDraft, isSuspended, unknownIn } from './drafts.ts'
import { isLookup, isWhole, listed } from './pending-fate.ts'
import { fresh, type Pending, type PendingCell, type Queue, type Trouble } from './pending.ts'
import type { RefusalCode } from './refusal-text.ts'
import type { WriteView } from './write-state.ts'

// A place of a link ("Root, Welder 1") is written by its number, and somebody may give the number another name, or let
// two places change theirs, while a value waits: it would be saved under the other name, and nobody would be told
// (decision 0031, 6b-5). So a cell with a place goes by itself only as long as that is called what it was called when it
// was typed; otherwise the person is asked. Of any other column a new name means the same column. Plain data and
// functions.

/** By the type of the records and the spot: what the places are called, as a table or a card has said it last. */
export type PlaceNames = ReadonlyMap<string, Label>
const keyOf = (type: string, spot: CellSpot): string => `${type} ${spotKey(spot)}`

export const withNamesOf = (
  names: PlaceNames,
  { type, names: own = {} }: Pick<WriteView, 'type' | 'names'>,
): PlaceNames =>
  Object.keys(own).length === 0
    ? names
    : new Map([
        ...names,
        ...Object.entries(own).map(([key, name]) => [`${type} ${key}`, name] as const),
      ])

/** In no language alike: whoever changes theirs is not to be asked. Nothing in common: nobody can say. */
const isOther = (then: Label, now: Label): boolean => {
  const both = Object.keys(then).filter((one) => now[one] !== undefined)
  return both.length === 0 || both.some((one) => then[one] !== now[one])
}

/** What the place is called now, where that is not what it was called when this was typed. */
export function renamedTo(
  names: PlaceNames,
  type: string | undefined,
  { spot, heading }: Pick<PendingCell, 'spot' | 'heading'>,
): Label | undefined {
  if (type === undefined || spot.slot === undefined || heading === undefined) return undefined
  const now = names.get(keyOf(type, spot))
  return now !== undefined && isOther(heading, now) ? now : undefined
}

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

/** "Save it all the same": to the places as they are called now, and to no later name. */
export function agreedToPlaces(
  queue: Queue,
  id: string,
  { names, typeOf }: PlacesKnown,
  now: number,
): Queue {
  const one = queue.find((other) => other.id === id)
  if (one === undefined || !isAsked(one) || !isWhole(one)) return queue
  const cells = one.cells.map((cell) => {
    const heading = renamedTo(names, typeOf(one.view), cell)
    return heading === undefined ? cell : { ...cell, heading }
  })
  return swapped(queue, one, [{ ...goingAgain({ ...one, cells }), at: now }])
}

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
      renamedTo(names, typeOf(one.view), cell) !== undefined
    if (isAsked(one)) {
      if (!one.cells.some(isMoved)) queue = swapped(queue, one, [goingAgain(one)])
    } else if (isOpenDraft(one)) {
      // They stand beside the row like any cell that is wrong. What is under another text is not sent, and asked later.
      const unknown = unknownIn(queue, one)
      const apart = one.cells.filter(
        (cell) =>
          isMoved(cell) &&
          plainOf(cell.value) !== '' &&
          !unknown.has(spotKey(cell.spot)) &&
          !isSuspended(queue, one, cell),
      )
      if (apart.length === 0) continue
      const { record, view, at } = one
      const asked = apart.map((cell): Pending => ({
        ...{ ...fresh, id: `${id} ${spotKey(cell.spot)}`, kind: 'update', phase: 'listed' },
        ...{ record, view, at, version: null, trouble: ASKED },
        near: groundsIn(one.cells, cell.spot),
        cells: [{ ...cell, bases: [''] }],
      }))
      const row = { ...one, cells: one.cells.filter((cell) => !apart.includes(cell)) }
      queue = [...swapped(queue, one, [row]), ...asked]
      beside = [...beside, ...asked]
    } else if (one.cells.some(isMoved) && !inFlight.has(id)) {
      // Of a row that may be there already nothing is taken out: all of it is asked, at the cells.
      const fields = one.cells.filter(isMoved).map(({ spot: { field, slot } }) => ({
        ...{ path: field, code: CODE },
        ...(slot === undefined ? {} : { index: slot }),
      }))
      const trouble: Trouble = isDraft(one) ? { code: CODE, fields } : ASKED
      if (one.phase !== 'listed')
        queue = listed(queue, one, trouble, { isUnsure: one.phase === 'sent' })
      else if (!GONE.has(one.trouble?.code ?? 'forbidden') && canGo(one))
        queue = swapped(queue, one, [{ ...one, trouble }])
    }
  }
  return { queue, beside }
}
/** A text that could not be read has to be typed anew all the same. */
const canGo = (one: Pending): boolean => isWhole(one) || one.trouble?.code === 'left_open'
