import { foldKey } from '@qualitek/engine/records'
import { plainOf, spotKey, type CellSpot } from './cell-spot.ts'
import { foundBeside } from './found-beside.ts'
import { givenTo, givesClosed } from './given.ts'
import { isApart, placesSent } from './gone-cells.ts'
import { besideOf, groundsOf } from './lookup.ts'
import {
  fresh,
  has,
  isAt,
  isTypedCell,
  withCells,
  type DraftInfo,
  type NewCell,
  type Pending,
  type PendingCell,
  type Queue,
  type Trouble,
} from './pending.ts'

// A row that is typed under the table and is no record yet (decision 0024, section 5): in the queue as the opening of
// that record, which goes once the person has left the row and it may be opened. What cannot be read, and what the
// server is still to look up, waits beside it as in any other row. Plain data and functions.

export interface Draft extends Pending {
  readonly draft: DraftInfo
}
export const isDraft = (one: Pending): one is Draft => one.draft !== undefined
/** Nothing of it was sent: what is typed into the row is still a part of it. */
export const isOpenDraft = (one: Pending): one is Draft => isDraft(one) && one.request === null
export const draftIn = (queue: Queue, record: string): Draft | undefined =>
  queue.filter(isOpenDraft).find((one) => one.record === record)

const beside = (queue: Queue, one: Pending): Queue =>
  queue.filter((other) => other !== one && other.record === one.record)
/** It came along from the row before, and is no value of this one: it is still being looked up, or is wrong. */
export const isCarriedOnly = ({ kind, cells }: Pending): boolean =>
  kind === 'update' && cells.length > 0 && cells.every(({ isCarried }) => isCarried === true)
const isOpenBox = ({ phase }: Pending): boolean => phase === 'box'

/**
 * The person has made it theirs: something was typed into it, or they have pressed Enter on its number. Any other
 * is left without a word.
 */
export const isBegun = (queue: Queue, one: Draft): boolean =>
  hasOwn(one) ||
  beside(queue, one).some(
    (other) => !isCarriedOnly(other) && (!isOpenBox(other) || other.isTouched === true),
  )
const hasOwn = ({ draft, cells }: Draft): boolean =>
  draft.isAccepted === true || cells.some(isTypedCell)

/** What the person has typed there is not known yet, or cannot be read: by the spots. */
export const unknownIn = (queue: Queue, one: Pending): ReadonlySet<string> =>
  new Set(
    beside(queue, one)
      .filter((other) => !isOpenBox(other) && !isCarriedOnly(other))
      .flatMap(({ cells }) => cells.map(({ spot }) => spotKey(spot))),
  )
/**
 * What came along with another cell of the row (`on`) is not shown for as long as something else is typed there: the
 * diameter of the drawing before would be saved with this one. It is back when that is taken back.
 */
export const isSuspended = (queue: Queue, one: Pending, cell: PendingCell): boolean => {
  const { spot, isCarried, on } = cell
  if (isCarried === true && on !== undefined && isChanging(queue, one, on)) return true
  return !isOwn(cell) && comingIn(queue, one).has(spotKey(spot))
}
/** What the person has typed there, or has emptied; or nobody types there. */
const isOwn = ({ isCarried, isFixed }: PendingCell): boolean =>
  isCarried !== true || isFixed === true
/** The cells a linked record may give something to once it is known what: until then nobody can say what stands there. */
const comingIn = (queue: Queue, one: Pending): ReadonlySet<string> =>
  new Set(
    beside(queue, one)
      .filter(({ phase }) => phase === 'lookup')
      .flatMap(({ cells }) => cells.flatMap(({ spot: { gives = [] } }) => gives))
      .map(({ spot }) => spotKey(spot)),
  )

/** The same number typed once more is no other drawing, as far as anybody can see. */
export function isChanging(queue: Queue, one: Pending, key: string): boolean {
  const now = nameIn(one.cells.find((cell) => isAt(cell, key)))
  return beside(queue, one)
    .filter((other) => !isOpenBox(other) && !isCarriedOnly(other) && !isApart(other))
    .flatMap(({ cells }) => cells.filter((cell) => isAt(cell, key)))
    .some((cell) => now === null || nameIn(cell) !== now)
}
/** What the cell shows; null: nothing, or nobody knows what it is called. */
function nameIn(cell: PendingCell | undefined): string | null {
  const name = cell?.shown ?? (cell?.look?.isChosen === true ? '' : (cell?.text ?? ''))
  return name.trim() === '' ? null : foldKey(name)
}

/** The cells a new record cannot do without, that have nothing in them. */
export function missingIn(queue: Queue, one: Draft): readonly CellSpot[] {
  const unknown = unknownIn(queue, one)
  const waits = new Set([
    ...comingIn(queue, one),
    ...beside(queue, one)
      .filter((other) => other.phase === 'lookup' || isCarriedOnly(other))
      .flatMap(({ cells }) => cells.map(({ spot }) => spotKey(spot))),
  ])
  return one.draft.needs.filter((spot) => {
    const key = spotKey(spot)
    if (unknown.has(key) || waits.has(key)) return false
    const cell = one.cells.find((other) => isAt(other, key))
    return cell === undefined || plainOf(cell.value) === '' || isSuspended(queue, one, cell)
  })
}

/**
 * What the record cannot be opened without: a part of its number, whose it is, whatever may not be empty, and what came
 * along from the row before or hangs on this cell. Opened now, the weld would have the number `ISO-1 / W07` and no spool.
 * What came along holds it whatever the cell is, also once it is known to be wrong: the person has seen it there and
 * gone on, and would not be told that the record was opened without it.
 *
 * One that was filled in on a page of its own waits for all of it, whatever cell it is: the page has said that it cannot
 * be saved like that, and the table under it has no room to show what the record was opened without.
 *
 * Nothing waits for a cell whose column is gone (gone-cells.ts): it is listed by itself, and nobody can put it right.
 */
function holding(queue: Queue, one: Draft): Queue {
  const awaited = new Set([
    ...one.cells.flatMap(({ on }) => on ?? []),
    ...one.draft.needs.map(spotKey),
  ])
  const all = beside(queue, one).filter((other) => !isApart(other))
  return all.filter(
    (other) =>
      isCarriedOnly(other) ||
      (!isOpenBox(other) &&
        (one.draft.isOfPage === true ||
          (other.phase === 'lookup' && other.cells.some(({ spot }) => spot.gives !== undefined)) ||
          other.cells.some(
            ({ spot }) => spot.key === true || spot.shares === true || awaited.has(spotKey(spot)),
          ))),
  )
}

const isReady = (queue: Queue, one: Draft): boolean =>
  one.trouble === null &&
  hasOwn(one) &&
  missingIn(queue, one).length === 0 &&
  holding(queue, one).length === 0

/** It will not be opened by itself, wherever the person is: something is missing or wrong. */
export function isStuck(queue: Queue, one: Pending): boolean {
  if (!isDraft(one)) return false
  // Nobody knows whether it was opened; the person says when it is to be tried again.
  if (one.request !== null) return one.phase === 'listed'
  if (!isBegun(queue, one)) return false
  return (
    one.trouble !== null ||
    missingIn(queue, one).length > 0 ||
    holding(queue, one).some(({ phase }) => phase === 'listed') ||
    // All there is of it cannot be read.
    (!hasOwn(one) && !beside(queue, one).some(({ phase }) => phase === 'lookup'))
  )
}
/** The same, and the person has left the row: it is told of. */
export const isToldOf = (queue: Queue, one: Pending): boolean =>
  isStuck(queue, one) && one.draft?.wasLeft === true

/**
 * Of a row that was filled in on its page, and left: the cells it waits for, with nothing in them or wrong. Not what
 * came along with a cell that is another one by now: it is not shown, and goes or comes back with that.
 */
export const heldBy = (queue: Queue, one: Draft): readonly CellSpot[] =>
  one.draft.isOfPage !== true || one.phase !== 'draft' || !isToldOf(queue, one)
    ? []
    : [
        ...missingIn(queue, one),
        ...holding(queue, one)
          .filter(({ phase }) => phase === 'listed')
          .flatMap(({ cells }) => cells.filter((cell) => !isSuspended(queue, one, cell)))
          .map(({ spot }) => spot),
      ]

/** Behind it goes what was typed into the same row. */
function atTheEnd(queue: Queue, one: Pending, next: Pending): Queue {
  const own = beside(queue, one)
  return [...queue.filter((other) => other !== one && !own.includes(other)), next, ...own]
}

/** The rows that may be opened now wait for their turn; one the person stands in again does not. */
export function readied(queue: Queue, standing: string | null): Queue {
  return queue.filter(isOpenDraft).reduce<Queue>((all, one) => {
    const isGoing = one.record !== standing && isReady(all, one)
    if (isGoing && one.phase === 'draft') return atTheEnd(all, one, { ...one, phase: 'waiting' })
    if (isGoing || one.phase !== 'waiting') return all
    return all.map((other) => (other === one ? { ...one, phase: 'draft' } : other))
  }, queue)
}

/** What was wrong may be right by now. A number that is taken stays so until a part of it is another one. */
const troubleAfter = ({ trouble }: Pending, { key, shares }: CellSpot): Trouble | null =>
  trouble?.code === 'key_taken' && key !== true && shares !== true ? trouble : null

/**
 * What came along with a record is back, for the person has chosen that one again in a window (decision 251). Nobody has
 * seen it in the row since it went: the row waits until they have been there.
 */
const BACK = 'came_back'
export const withBack = (queue: Queue, record: string, spot: CellSpot, value: string): Queue => {
  const one = draftIn(queue, record)
  const key = spotKey(spot)
  if (
    one === undefined ||
    plainOf(one.cells.find((cell) => isAt(cell, key))?.value) !== plainOf(value)
  )
    return queue
  const waiting = beside(queue, one).filter(isCarriedOnly)
  const fields = [
    ...one.cells.filter((cell) => !isOwn(cell) && plainOf(cell.value) !== ''),
    ...waiting.flatMap(({ cells }) => cells),
  ]
    .filter(({ on }) => on === key)
    .map(({ spot: { field, item } }) => ({
      ...{ path: field, code: BACK },
      ...(item === undefined ? {} : { item }),
    }))
  if (fields.length === 0 || one.trouble !== null) return queue
  return queue.map((other) => (other === one ? { ...one, trouble: { code: BACK, fields } } : other))
}
/** They have been in the row, and have left it as it is. */
export const seenThere = (queue: Queue, record: string | null): Queue =>
  queue.map((one) =>
    one.record === record && isOpenDraft(one) && one.trouble?.code === BACK
      ? { ...one, trouble: null }
      : one,
  )
/** What they type over one that is back is theirs; all of them go with another record. */
function backAfter(
  trouble: Trouble,
  { spot, isCarried }: PendingCell,
  isOther: boolean,
): Trouble | null {
  const fields = (trouble.fields ?? []).filter(
    ({ path, item }) => isCarried === true || path !== spot.field || item !== spot.item,
  )
  return isOther || fields.length === 0 ? null : { ...trouble, fields }
}

const nearAfter = (one: Pending, spot: CellSpot, plain: string): Pending =>
  one.near.some((near) => isAt(near, spotKey(spot)))
    ? {
        ...one,
        near: one.near.map((near) => (isAt(near, spotKey(spot)) ? { ...near, plain } : near)),
      }
    : one

/**
 * A value takes its place in the row. Where another record is linked now, what came along with the one before goes; what
 * was typed there stays. That one may have come along itself, and is only known now: then nothing goes.
 */
export function intoDraft(queue: Queue, one: Draft, cell: PendingCell): Queue {
  const key = spotKey(cell.spot)
  const plain = plainOf(cell.value)
  const before = one.cells.find((other) => isAt(other, key))
  const isOther = cell.isCarried !== true && plainOf(before?.value) !== plain
  const goes = ({ isCarried, on }: PendingCell): boolean =>
    isOther && isCarried === true && on === key
  const isWith = one.trouble?.fields?.some(({ path, item }) =>
    one.cells.some(({ spot, on }) => on === key && spot.field === path && spot.item === item),
  )
  const next: Draft = {
    ...one,
    trouble:
      one.trouble?.code === BACK
        ? backAfter(one.trouble, cell, isOther && isWith === true)
        : troubleAfter(one, cell.spot),
    cells: [
      ...one.cells.filter((other) => other !== before && !goes(other)),
      { ...cell, bases: [''] },
    ],
  }
  return queue.flatMap((other) => {
    if (other === one) return [next]
    if (other.record !== one.record) return [other]
    return isCarriedOnly(other) && other.cells.every(goes)
      ? []
      : [nearAfter(other, cell.spot, plain)]
  })
}

/** What has become known since belongs to the row for as long as that has not been sent. */
export function folded(queue: Queue): Queue {
  const known = queue.filter(
    ({ kind, phase, request }) => kind === 'update' && phase === 'waiting' && request === null,
  )
  return known.reduce<Queue>((all, one) => {
    const draft = draftIn(all, one.record)
    // It may have gone with what it came along with.
    if (draft === undefined || !all.some(({ id }) => id === one.id)) return all
    const rest = all.filter(({ id }) => id !== one.id)
    return one.cells.reduce<Queue>((next, cell) => {
      const now = draftIn(next, one.record)
      if (now === undefined) return next
      return withGiven(intoDraft(next, now, foundBeside(cell, groundsOf(one))), one.record, cell)
    }, rest)
  }, queue)
}

/** What came along to the cell goes. */
const withoutCell = (queue: Queue, one: Draft, key: string): Queue =>
  queue.map((other) =>
    other === one ? { ...one, cells: one.cells.filter((cell) => !isAt(cell, key)) } : other,
  )

/**
 * What the linked record has takes its place in the row, also over what the row before had there; where the person has
 * typed something, or has emptied the cell, that stays. Where the record has nothing all stays as it is.
 */
function withGiven(queue: Queue, record: string, link: PendingCell): Queue {
  const on = spotKey(link.spot)
  return (link.spot.gives ?? []).reduce<Queue>((all, { spot }) => {
    const key = spotKey(spot)
    const [one, cell] = [draftIn(all, record), givenTo(link, key)]
    const stands = one?.cells.find((other) => isAt(other, key))
    // What the row before had there is not what this record has.
    if (one !== undefined && stands !== undefined && !isOwn(stands) && givesClosed(link, key))
      return withoutCell(all, one, key)
    if (one === undefined || cell === null || (stands !== undefined && isOwn(stands))) return all
    // What was wrong there in the row before is not wanted either.
    const rest = all.filter((other) => !(isCarriedOnly(other) && has(other, record, key)))
    const found = foundBeside(cell, besideOf({ spot, near: groundsIn(one.cells, spot) }))
    return intoDraft(rest, one, { ...found, isCarried: true, on, bases: [''] })
  }, queue)
}

/** Beside what a text of the cell is looked for, by the cells of its row. */
export const groundsIn = (cells: readonly NewCell[], spot: CellSpot): Pending['near'] =>
  (spot.within ?? []).map((field) => ({
    spot: { field, link: true },
    plain: plainOf(cells.find((cell) => isAt(cell, spotKey({ field })))?.value),
  }))
/** The same by what is in the new row now. */
export function groundsAt(queue: Queue, record: string, spot: CellSpot): Pending['near'] {
  const one = queue.find((other) => other.kind === 'create' && other.record === record)
  return one === undefined ? [] : groundsIn(one.cells, spot)
}

/** Something else is typed into the cell: what was typed there before and is not known is gone. */
const withoutOwn = (queue: Queue, record: string, key: string): Queue =>
  queue.flatMap((one) =>
    one.kind === 'update' && !isOpenBox(one) && has(one, record, key)
      ? withCells(
          one,
          one.cells.filter((cell) => !isAt(cell, key)),
        )
      : [one],
  )

export interface PutInDraft {
  readonly cell: PendingCell
  /** A text that is to be looked up, or cannot be read: no value of the row yet, it waits beside it. Null: a value. */
  readonly waits: Pick<Pending, 'id' | 'phase' | 'trouble'> | null
  readonly now: number
}
export function putInDraft(queue: Queue, one: Draft, { cell, waits, now }: PutInDraft): Queue {
  const key = spotKey(cell.spot)
  const coming = queue.find(
    (other) => other.record === one.record && isCarriedOnly(other) && has(other, one.record, key),
  )
  // What was still coming along is not wanted, nor is what came with it.
  if (coming !== undefined) {
    const without = withoutCarried(queue, coming)
    const left = draftIn(without, one.record)
    return left === undefined ? without : putInDraft(without, left, { cell, waits, now })
  }
  const rest = withoutOwn(queue, one.record, key)
  if (waits === null) {
    const typed: Draft = { ...one, at: now }
    const all = rest.map((other) => (other === one ? typed : other))
    const beside = besideOf({ spot: cell.spot, near: groundsIn(typed.cells, cell.spot) })
    return intoDraft(all, typed, foundBeside(cell, beside))
  }
  const { record, view } = one
  const own = one.cells.find((other) => isAt(other, key))
  const next: Pending = {
    ...{ ...fresh, ...waits, record, view, version: null, at: now, kind: 'update' },
    near: groundsIn(one.cells, cell.spot),
    cells: [{ ...cell, bases: [plainOf(own?.value)] }],
  }
  return [...rest, next]
}

/**
 * What is sent of it. Where something was typed that is not known or cannot be read, that is what the person sees: the
 * value that came along, or that they had typed before it, is not theirs any more.
 */
export function toBeSent(queue: Queue, one: Pending): Pending['cells'] {
  if (!isDraft(one)) return one.cells
  const unknown = unknownIn(queue, one)
  return one.cells.filter(({ spot }) => !unknown.has(spotKey(spot)))
}

/** The person has gone to this record, or to none: a row they have not begun goes, any other may be opened now. */
export function leftFor(queue: Queue, standing: string | null): Queue {
  const left = queue.map((one) =>
    isOpenDraft(one) && one.record !== standing && one.draft.wasLeft !== true
      ? { ...one, draft: { ...one.draft, wasLeft: true as const } }
      : one,
  )
  return withoutUnbegun(left, standing)
}

export function withoutUnbegun(queue: Queue, standing: string | null = null): Queue {
  const gone = new Set(
    queue
      .filter(isOpenDraft)
      .filter((one) => one.record !== standing && !isBegun(queue, one))
      .map(({ record }) => record),
  )
  return gone.size === 0 ? queue : queue.filter(({ record }) => !gone.has(record))
}

/** It is filled in on a page of its own from now on, and stays such a row wherever it is typed into later. */
export const ofPage = (queue: Queue, record: string): Queue =>
  queue.map((one) =>
    isOpenDraft(one) && one.record === record && one.draft.isOfPage !== true
      ? { ...one, draft: { ...one.draft, isOfPage: true } }
      : one,
  )

/** Enter was pressed on its number. */
export const accepted = (queue: Queue, record: string, now: number): Queue =>
  queue.map((one) =>
    isOpenDraft(one) && one.record === record
      ? { ...one, at: now, trouble: null, draft: { ...one.draft, isAccepted: true } }
      : one,
  )

/** Something else is typed where it came along: it goes, and what came with it. */
function withoutCarried(queue: Queue, one: Pending): Queue {
  const keys = new Set(one.cells.map(({ spot }) => spotKey(spot)))
  const goes = ({ isCarried, on }: PendingCell): boolean =>
    isCarried === true && on !== undefined && keys.has(on)
  return queue.flatMap((other) => {
    if (other.id === one.id) return []
    if (other.record !== one.record || other.request !== null) return [other]
    if (isCarriedOnly(other)) return other.cells.every(goes) ? [] : [other]
    return isDraft(other)
      ? [{ ...other, cells: other.cells.filter((cell) => !goes(cell)) }]
      : [other]
  })
}

/** Left with everything that was typed into it; not once it was sent. */
export function discarded(queue: Queue, record: string): Queue {
  const one = queue.find((other) => isDraft(other) && other.record === record)
  return one === undefined || one.phase === 'sent'
    ? queue
    : queue.filter((other) => other.record !== record)
}

/** How many cells of what was typed there are in it; none of what nobody has typed. A row taken as it is counts too. */
export function typedCells(queue: Queue, one: Pending): number {
  if (isCarriedOnly(one)) return 0
  if (!isDraft(one)) return one.cells.length
  if (!isBegun(queue, one)) return 0
  const typed = one.cells.filter(isTypedCell).length
  return typed === 0 && !beside(queue, one).some((other) => !isCarriedOnly(other)) ? 1 : typed
}

/** Which of its cells an answer was about; of one that names none the number. */
export function troubledCells(
  one: Draft,
  spots: readonly CellSpot[],
): readonly { readonly spot: CellSpot; readonly trouble: Trouble }[] {
  const { trouble, cells, draft } = one
  if (trouble === null) return []
  const number = draft.number ?? cells[0]?.spot ?? draft.needs[0]
  const whole = number === undefined ? [] : [{ spot: number, trouble }]
  if (trouble.code === 'key_taken') return whole
  const known = [...cells.map(({ spot }) => spot), ...spots]
  const found = (trouble.fields ?? []).flatMap(({ path, item, index, code }) => {
    // Of a place the answer counts in what was sent, and says no number.
    const slot = index === undefined ? undefined : placesSent(one, path)[index]?.spot.slot
    const spot = known.find(
      (at) =>
        at.field === path &&
        (item === undefined || at.item === item) &&
        (at.slot === undefined || at.slot === slot),
    )
    return spot === undefined ? [] : [{ spot, trouble: { code: code as Trouble['code'] } }]
  })
  return found.length === 0 ? whole : found
}
