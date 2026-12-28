import { plainOf, spotKey, type CellSpot } from './cell-spot.ts'
import { isChanging, isDraft } from './drafts.ts'
import { givenTo } from './given.ts'
import {
  has,
  isAt,
  type Emptied,
  type NewCell,
  type Pending,
  type PendingCell,
  type Queue,
} from './pending.ts'

// A row that is on its way has already been sent with what came along from the row before. When something else is
// typed then into the cell which that came along with (the drawing), it must not stay with the new one (decision 0024,
// section 5): the write of the cell names those that go with it (`empties`). They are blank on the screen from then
// on, and are emptied in the same request; where the new one has something to give (given.ts), that is written instead.
// Plain data and functions.

const isTypedInto = (one: Pending, record: string, key: string): boolean =>
  one.kind === 'update' && one.phase !== 'box' && has(one, record, key)
const isWaiting = ({ kind, phase, request }: Pending): boolean =>
  kind === 'update' && phase !== 'box' && request === null

const withEmpties = (one: Pending, empties: readonly Emptied[]): Pending =>
  one.empties === undefined && empties.length === 0 ? one : { ...one, empties }
const without = (spots: readonly Emptied[] = [], key: string): readonly Emptied[] =>
  spots.filter((spot) => spotKey(spot) !== key)

/**
 * It is written after the drawing, wherever it stands: a name that is looked for in that one (its spool) waits until
 * the drawing is saved (lookup.ts). So what came along goes all the same, or it would not fit the other drawing and the
 * server would refuse that. Where nothing is to stand it may go as well.
 */
const isAfterOthers = ({ phase, cells }: Pending): boolean =>
  cells.every(
    ({ spot, value }) => value === null || (phase === 'lookup' && groundsOf(spot).length > 0),
  )

/** A value is typed into the cell: it is the person's own now, and stays whatever becomes of the drawing. */
function asOwn(queue: Queue, record: string, key: string): Queue {
  const typed = queue.findLast((one) => isTypedInto(one, record, key))
  if (typed !== undefined && isAfterOthers(typed)) return queue
  return queue.map((one) => {
    if (one.record !== record) return one
    if (isWaiting(one) && one.empties !== undefined)
      return withEmpties(one, without(one.empties, key))
    // The request is not changed by that: it has the value, or that nothing was said there, not whose it is.
    if (!isDraft(one) || one.request === null || !has(one, record, key)) return one
    return { ...one, cells: one.cells.map((cell) => (isAt(cell, key) ? owned(cell) : cell)) }
  })
}
const owned = ({
  spot,
  text,
  heading,
  bases,
  value,
  shown,
  look,
  beside,
  isPreset,
}: PendingCell): PendingCell => ({
  ...{ spot, text, bases },
  ...(heading === undefined ? {} : { heading }),
  ...(value === undefined ? {} : { value }),
  ...(shown === undefined ? {} : { shown }),
  ...(look === undefined ? {} : { look }),
  ...(beside === undefined ? {} : { beside }),
  ...(isPreset === undefined ? {} : { isPreset }),
})

/**
 * What goes with the cell in a row that is on its way: what came along with it, and also what the person had typed there
 * when they have typed something else over it that is looked for in the other drawing.
 */
function goingWith(queue: Queue, record: string, ground: CellSpot): readonly Emptied[] | null {
  const key = spotKey(ground)
  const going = queue.find((one) => isDraft(one) && one.request !== null && one.record === record)
  if (going === undefined) return null
  if (!isChanging(queue, going, key)) return []
  const isTypedOver = ({ spot }: PendingCell): boolean => {
    const typed = queue.findLast((one) => isTypedInto(one, record, spotKey(spot)))
    return groundsOf(spot).includes(key) && typed !== undefined && isAfterOthers(typed)
  }
  const goes = going.cells
    .filter((cell) => plainOf(cell.value) !== '')
    .filter((cell) => (cell.isCarried === true && cell.on === key) || isTypedOver(cell))
    .map(({ spot }) => spot)
  /** Nobody has typed there, nor emptied it: what the other drawing has may stand there. */
  const isFree = (spot: CellSpot): boolean => {
    const cell = going.cells.find((one) => isAt(one, spotKey(spot)))
    const isTheirs = cell !== undefined && (cell.isCarried !== true || cell.isFixed === true)
    return !isTheirs && !queue.some((one) => isTypedInto(one, record, spotKey(spot)))
  }
  const given = (ground.gives ?? [])
    .map(({ spot }) => spot)
    .filter((spot) => isFree(spot) && !goes.some((one) => spotKey(one) === spotKey(spot)))
    .map((spot): Emptied => ({ ...spot, stays: true }))
  return [...goes, ...given]
}
const groundsOf = ({ within = [] }: CellSpot): readonly string[] =>
  within.map((field) => spotKey({ field }))

/** `queue`: after something was typed into the cell; `before`: until then. `isKnown`: it could be read. */
export function withWhatGoes(
  before: Queue,
  queue: Queue,
  { record, spot }: { readonly record: string; readonly spot: CellSpot },
  isKnown: boolean,
): Queue {
  const key = spotKey(spot)
  const all = isKnown ? asOwn(queue, record, key) : queue
  // Also for the drawing that was typed before this.
  return [key, ...groundsOf(spot)].reduce(
    (now, one) => withEmptiesOf(before, now, record, one),
    all,
  )
}
function withEmptiesOf(before: Queue, all: Queue, record: string, key: string): Queue {
  const last = all.findLast((one) => isWaiting(one) && isTypedInto(one, record, key))
  if (last === undefined) return all
  // The row may be a record by now, and what was typed before this has not been saved.
  const kept = before.findLast((one) => isWaiting(one) && isTypedInto(one, record, key))?.empties
  const ground = last.cells.find((cell) => isAt(cell, key))?.spot
  const empties = (ground && goingWith(all, record, ground)) ?? kept ?? []
  return all.map((one) => (one === last ? withEmpties(one, empties) : one))
}

/** What is written there with it; null: what stands there stays. */
function insteadOf(one: Pending, { stays, ...spot }: Emptied): NewCell | null {
  const [given] = one.cells.flatMap((cell) => givenTo(cell, spotKey(spot)) ?? [])
  return given ?? (stays === true ? null : { spot, text: '', value: null })
}

/** Another record than the one that stands there: with the same one everything beside it stays. */
const isOther = ({ cells }: Pending): boolean =>
  cells.some(({ bases, value }) => bases.some((base) => base !== plainOf(value)))

/** What the write is sent with. `standing`: what is in the cell now, as far as anybody knows. */
export function withEmptied(one: Pending, standing: (spot: CellSpot) => string): Pending['cells'] {
  if (one.empties === undefined || !isOther(one)) return one.cells
  return [
    ...one.cells,
    ...one.empties
      .filter((spot) => !has(one, one.record, spotKey(spot)))
      .flatMap((spot) => {
        const cell = insteadOf(one, spot)
        return cell === null ? [] : [{ ...cell, bases: [standing(spot)] }]
      }),
  ]
}
/** It was not written: it is what was typed again, and what goes with that still; not what the person has typed since. */
export function unwritten(queue: Queue, one: Pending): Pending {
  if (one.empties === undefined) return one
  const keys = new Set(one.empties.map(spotKey))
  const cells = one.cells.filter(({ spot }) => !keys.has(spotKey(spot)))
  const isTypedSince = (spot: CellSpot): boolean =>
    queue.some(
      (other) =>
        other !== one &&
        other.phase !== 'listed' &&
        !isAfterOthers(other) &&
        isTypedInto(other, one.record, spotKey(spot)),
    )
  return {
    ...withEmpties(
      one,
      one.empties.filter((spot) => !isTypedSince(spot)),
    ),
    cells,
  }
}

/** The write with which the cell will be another one, and what stands in it by then for whoever looks. */
export function emptiedBy(
  queue: Queue,
  record: string,
  key: string,
): { readonly by: Pending; readonly cell: NewCell } | undefined {
  const by = queue.findLast(
    (one) => one.record === record && one.empties?.some((spot) => spotKey(spot) === key) === true,
  )
  const spot = by?.empties?.find((one) => spotKey(one) === key)
  if (by === undefined || spot === undefined) return undefined
  // It is known by now which record was meant, and it is the one that stood there.
  if (by.cells.every(({ value }) => value !== undefined) && !isOther(by)) return undefined
  // Nobody knows yet what it is given.
  const cell = insteadOf(by, by.phase === 'lookup' ? { ...spot, stays: undefined } : spot)
  return cell === null ? undefined : { by, cell }
}
