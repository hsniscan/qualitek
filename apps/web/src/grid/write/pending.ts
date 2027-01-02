import type { RecordFieldError } from '../../api/record-refusals.ts'
import type { RecordCan } from '../../api/record-schemas.ts'
import { pathOf, textAt, type Marked } from '../marks/marks.ts'
import type { Label } from '../types.ts'
import {
  beneathBoth,
  beneathTaken,
  idsInPlain,
  idsOf,
  isBeside,
  isWeighty,
  linksAt,
  ownLinkEdit,
  plainOf,
  spotKey,
  valueAt,
  type CellSpot,
  type LinkEdit,
  type MadeOf,
  type SpotValue,
  type StandingLink,
} from './cell-spot.ts'
import { draftIn, groundsAt, groundsIn, putInDraft } from './drafts.ts'
import { withWhatGoes } from './goes-with.ts'
import { foundTogether } from './found-beside.ts'
import { textOfBoth } from './link-change.ts'
import type { Beside, Lookup } from './lookup.ts'
import { isOwnThere, isWrittenSince, ownSince, type OwnChange } from './own-changes.ts'
import type { CellValue } from './read-cell.ts'
import type { RefusalCode } from './refusal-text.ts'

// What was typed and is not known to be saved (decision 0024, section 4): plain data and functions; who
// sends it is in write-store.ts. A write is of one record and has one cell, or several that are to be
// written, and undone, together. It is held by the ids of the record and of the spot, never by a row.

export interface RowNumber {
  readonly spot: CellSpot
  readonly text: string
}

export interface PendingCell {
  readonly spot: CellSpot
  /** What the person typed. */
  readonly text: string
  /** What its column was called when it was typed: it is told by that when the column is gone. */
  readonly heading?: Label
  /** Of one whose column is gone (row-number.ts): the number its row was last seen with, and where that stands. */
  readonly row?: RowNumber
  /** Not there: the text could not be read, or is still being typed. Such a cell is never sent. */
  readonly value?: CellValue | null
  /** What to write in the cell instead of the text: the name of a record chosen from a list. Never kept. */
  readonly shown?: string
  /** Of a text that names a record, a company or a person: what is known of whom it means. */
  readonly look?: Lookup
  /** Of a record that hangs on others of its row: beside which it was found (found-beside.ts). */
  readonly beside?: Beside
  /** Of a cell with several links: those that stood there when it was typed, by their ids. */
  readonly links?: readonly StandingLink[]
  /**
   * It was made in the list of a cell with more links than a box takes, and is no whole: only what differs from `links`
   * is the person's, and they are then what was shown to them there, with their own that was not saved yet. Said when it
   * is typed, for the number of links may be another one by the time it is sent. `text` is never the text of a box.
   */
  readonly isChange?: true
  /**
   * The person agreed that what this text, which stands there, names besides goes with it. Empty: to nothing yet, and the
   * server asks.
   */
  readonly drops?: string
  /** Of the same once it was sent: what the request says of them. */
  readonly edit?: LinkEdit
  /**
   * What stood there when the person began to type, the first of them; any other is a value of their own
   * of which nobody knows whether it was written. With several nobody knows what stands there now either.
   */
  readonly bases: readonly string[]
  /** Of a new row (drafts.ts): it came along from the row before, or by itself; nobody has typed it. */
  readonly isCarried?: true
  /** With `isCarried`: the spot it came along with, by its key; it goes when something else is there. */
  readonly on?: string
  /** Of a new row: the server writes it by itself. It is shown and never sent. */
  readonly isFixed?: true
  /**
   * Of a new row: what the server writes when nothing is said, and nobody has typed it. It is shown and never sent:
   * said by the person it would be theirs, and no rule would touch it again (decision 0030, section 2).
   */
  readonly isPreset?: true
}

/** Somebody has typed it into a new row. */
export const isTypedCell = ({ isCarried, isFixed, isPreset, value }: PendingCell): boolean =>
  isCarried !== true && isFixed !== true && isPreset !== true && plainOf(value) !== ''

/** Of a record that is opened in a row under the table (decision 0024, section 5). */
export interface DraftInfo {
  /** Among the new rows: the order they were begun in. */
  readonly place: number
  /** What a new record cannot do without. */
  readonly needs: readonly CellSpot[]
  /** The cell people know it by. */
  readonly number: CellSpot | null
  /** Enter was pressed on its number: what is in it is what the person wants. */
  readonly isAccepted?: true
  /** They have been elsewhere since: what is missing is told from then on. */
  readonly wasLeft?: true
  /** It was filled in on a page of its own (NewRowPage.tsx): it waits for everything that is wrong in it. */
  readonly isOfPage?: true
}

/**
 * Why the person is asked: the cell was changed, or what belongs to it, or the record once more; `shares`: with
 * this company others will see the record; `place`: it is called something else than when this was typed
 * (renamed-places.ts); `text`: what an upload has left there names more than this, and the rest would be gone.
 */
export type Asks = 'cell' | 'beside' | 'again' | 'shares' | 'place' | 'text'

export interface Trouble {
  readonly code: RefusalCode
  /** Mostly somebody else was faster: theirs or mine? */
  readonly asks?: Asks
  /** Asked about a text: that one, as it stood there. What the person agrees to is said of it and of no other. */
  readonly under?: string
  /** What is wrong with which field, of a write with several. */
  readonly fields?: readonly RecordFieldError[]
  /** key_taken: who has the number, when this person sees it. */
  readonly holder?: { readonly id: string; readonly key: string | null }
}

interface TroubleParts {
  readonly code: RefusalCode
  readonly asks?: Asks | undefined
  readonly under?: string | undefined
  readonly fields?: readonly RecordFieldError[] | undefined
}

/** Values that stood in a spot, or will once an answer is there: only compared. */
export interface Brings {
  readonly spot: CellSpot
  readonly plains: readonly string[]
}

/** An undoing in the line of its record, or a doing again (undoing.ts). */
export interface Reverting {
  /** The press it is for. */
  readonly press: string
  /** What stands in the cells after it. Until its answer is there nobody knows whether it does. */
  readonly brings: readonly Brings[]
  /** What is undone; null: its turn has not come, and until then it only keeps its place. */
  readonly operation: string | null
  /** Listed: given up without an answer, counted with the questions of the lists. */
  readonly since?: number
  /** It is of the record itself, which goes with it or comes again. */
  readonly isWhole?: true
  /** Nothing was written: what was asked for is taken back (asked.ts). */
  readonly withdraws?: readonly string[]
}

export interface Pending {
  readonly id: string
  /** `revert`: of no cell of its own (`revert`). */
  readonly kind: 'create' | 'update' | 'revert'
  readonly record: string
  /** The table it was typed in, or the card before one (view-id.ts). */
  readonly view: string
  /** What the record was called then: it may be in no table that is looked at when this is told. */
  readonly number?: string
  readonly cells: readonly PendingCell[]
  /** Of the record, when the bases stood there; null: it is only being opened, or was not read. */
  readonly version: number | null
  /**
   * The person has seen something newer in the cell than the row of that version has: it is not compared with that
   * row. It goes with the version all the same, so that the server refuses it and says what is there.
   */
  readonly isRowOlder?: true
  /** What they typed there before waits for a yes: sent also when it is what stands there, for that takes it back. */
  readonly isOverAsked?: true
  /** What stood in the cells that have a meaning together with these. */
  readonly near: readonly Near[]
  readonly at: number
  /**
   * `box`: the cell is open. `lookup`: the server is to say whom the text means. `sent`: on its way, or sent and
   * without an answer: it stays as it is. `draft`: a new row that is still being typed.
   */
  readonly phase: 'box' | 'lookup' | 'waiting' | 'sent' | 'listed' | 'draft'
  /** The one request it goes with, however often. Of a listed one: nobody knows whether it was written. */
  readonly request: { readonly id: string; readonly version: number } | null
  /** Times in a row without an answer. */
  readonly tries: number
  /** Errors of the server. */
  readonly faults: number
  readonly notBefore: number
  /** Conflicts that were settled without asking. */
  readonly clashes: number
  readonly trouble: Trouble | null
  /** Of an open cell: something was typed. */
  readonly isTouched?: true
  /** Of a new row under the table. */
  readonly draft?: DraftInfo
  /** Cells that are emptied with it (goes-with.ts); they are among `cells` from when it is sent. */
  readonly empties?: readonly Emptied[]
  readonly revert?: Reverting
  /** Of a name: a record with that number was opened, or may have been, while the server was asked for it. */
  readonly isSoughtAgain?: true
}
/** `stays`: only over what stands there, where the linked record has something for it. */
export type Emptied = CellSpot & { readonly stays?: true | undefined }
export interface Near {
  readonly spot: CellSpot
  readonly plain: string
  /** What may stand there as well, by an undoing of this person that had no answer yet. */
  readonly also?: readonly string[] | undefined
}
export type Queue = readonly Pending[]

/** Without what linked records, people and parties are called: only what was typed, and ids. */
export const withoutNames = (one: Pending): Pending => ({
  ...one,
  cells: one.cells.map(({ spot, text, bases, value, look, links, isChange, edit, ...carried }) => ({
    ...{ spot, text, bases, ...withoutShown(carried) },
    ...(value === undefined ? {} : { value }),
    ...(look === undefined ? {} : { look: withoutGivenNames(look) }),
    ...(links === undefined ? {} : { links }),
    ...(isChange === undefined ? {} : { isChange }),
    ...(edit === undefined ? {} : { edit }),
  })),
  trouble: one.trouble === null ? null : withoutHolder(one.trouble),
})

/** What a linked record gives may be a name as well. */
const withoutGivenNames = (look: Lookup): Lookup =>
  look.parts.every(({ gives }) => gives === undefined)
    ? look
    : {
        ...look,
        parts: look.parts.map(({ gives, ...part }) => ({
          ...part,
          ...(gives === undefined
            ? {}
            : {
                gives: Object.fromEntries(
                  Object.entries(gives).map(([from, { value }]) => [from, { value }]),
                ),
              }),
        })),
      }

/** What it is called, and where the value of a new row comes from. */
type Origin = Pick<
  PendingCell,
  'heading' | 'row' | 'beside' | 'isCarried' | 'on' | 'isFixed' | 'isPreset'
>
const withoutShown = ({
  heading,
  row,
  beside,
  isCarried,
  on,
  isFixed,
  isPreset,
}: Origin): Origin => ({
  ...(heading === undefined ? {} : { heading }),
  ...(row === undefined ? {} : { row }),
  ...(beside === undefined ? {} : { beside }),
  ...(isCarried === undefined ? {} : { isCarried }),
  ...(on === undefined ? {} : { on }),
  ...(isFixed === undefined ? {} : { isFixed }),
  ...(isPreset === undefined ? {} : { isPreset }),
})

/** Who has the number is a name too. */
export const withoutHolder = ({ code, asks, under, fields }: TroubleParts): Trouble => ({
  code,
  ...(asks === undefined ? {} : { asks }),
  ...(under === undefined ? {} : { under }),
  ...(fields === undefined ? {} : { fields }),
})

/** A record as it was last read in a table. */
export interface ReadRow {
  readonly id: string
  readonly version: number
  readonly key: string | null
  /** Fields this person may not see on this row only. */
  readonly closed: readonly string[]
  /** What they may do with it. */
  readonly can?: RecordCan | undefined
  readonly values: Readonly<Record<string, unknown>>
  /** What an upload has left there that is to be looked at (grid/marks/). */
  readonly texts?: Marked['texts']
  readonly doubts?: Marked['doubts']
  readonly approved?: Marked['approved']
  /** The table: another one has other columns. */
  readonly view: string
}

export const isLive = ({ phase }: Pending): boolean => phase === 'waiting' || phase === 'sent'
/** It will be saved without another word of the person. */
export const isOnItsWay = (one: Pending): boolean => isLive(one) || one.phase === 'lookup'
/** The opening of a record of which nobody knows whether it is there: what follows waits for it. */
export const isUnsureOpening = ({ kind, phase, request }: Pending): boolean =>
  kind === 'create' && phase === 'listed' && request !== null
/** What is typed after it is compared with it. */
export const isAhead = (one: Pending): boolean =>
  isLive(one) || isUnsureOpening(one) || one.phase === 'draft'

export const isAt = ({ spot }: { readonly spot: CellSpot }, key: string): boolean =>
  spotKey(spot) === key
export const has = (one: Pending, record: string, key: string): boolean =>
  one.record === record && one.cells.some((cell) => isAt(cell, key))
/** Whether the row says what stands in the cells: a column may have been closed to this person since. */
export const isTold = (row: ReadRow, cells: readonly PendingCell[]): boolean =>
  cells.every(({ spot }) => valueAt(row.values, spot) !== undefined)
export const plainIn = (row: ReadRow, spot: CellSpot): string => plainOf(valueAt(row.values, spot))
/** A text of an upload stands there: the value is empty, and still it is something to empty. */
export const isUnderText = (row: ReadRow | null, spot: CellSpot): boolean =>
  row !== null && textAt(row, pathOf(spot)) !== undefined

/** What the undoings of a cell will bring that are on their way, or of which nobody knows; those behind `after`. */
function comingTo(queue: Queue, record: string, key: string, after?: Pending): readonly string[] {
  const behind = after === undefined ? queue : queue.slice(queue.indexOf(after) + 1)
  const plains = behind.flatMap(({ record: own, revert }) =>
    own !== record || revert === undefined
      ? []
      : revert.brings.filter((one) => isAt(one, key)).flatMap((one) => one.plains),
  )
  return [...new Set(plains)]
}
/** An undoing of the cell is on its way, whatever else was typed there since. */
export const isReverting = (queue: Queue, record: string, key: string): boolean =>
  queue.some(
    (one) =>
      one.record === record &&
      isLive(one) &&
      one.revert?.brings.some((cell) => isAt(cell, key)) === true,
  )

/**
 * An undoing of the record is on its way, or nobody knows what came of it; of those behind `after`. The server may
 * change any of its cells with it, as one that a rule has written (decision 0030, section 6), and says so only in its
 * answer: until then nobody knows what stands there.
 */
export const mayChange = (queue: Queue, record: string, after?: Pending): boolean =>
  (after === undefined ? queue : queue.slice(queue.indexOf(after) + 1)).some(
    (one) => one.record === record && one.revert !== undefined,
  )

/** Something else goes to the server for the record behind `after`; left out: anything at all. */
const isFollowed = (queue: Queue, record: string, after?: Pending): boolean =>
  mayChange(queue, record, after) ||
  (after === undefined ? queue : queue.slice(queue.indexOf(after) + 1)).some(
    (one) => one.record === record && isLive(one),
  )

/**
 * Whether it makes a difference that `one`, which has not been sent, goes before `value` is typed over it: in the end
 * all is as if each had been saved when it was typed (decision 0030, 4a). A rule goes by what stands in the record when
 * something is written: it leaves a value of the person alone, and fills in a cell that they have emptied. So what was
 * typed in between has to find the one before; and back to what stood there, nothing would be sent at all.
 */
const isSeenBetween = (queue: Queue, one: Pending, { spot, value }: NewCell): boolean => {
  const [now, key] = [plainOf(value), spotKey(spot)]
  const [held] = one.cells
  const ahead = queue.slice(0, queue.indexOf(one))
  const before = ahead.findLast((other) => has(other, one.record, key))
  const stood = [...(held?.bases ?? []), ...comingTo(ahead, one.record, key, before)]
  const isBack = plainOf(held?.value) !== now && stood.includes(now)
  return isBack || isFollowed(queue, one.record, one)
}

type Base = Pick<Pending, 'version' | 'near' | 'isRowOlder'> & Pick<PendingCell, 'bases'>

/** Where in the table somebody types. */
export interface TypedAt {
  readonly record: string
  readonly spot: CellSpot
  readonly view: string
  /** Of the columns of the table that can be written. */
  readonly spots: readonly CellSpot[]
  /** What they have seen in the cell elsewhere than in the row. */
  readonly stood?: string
  /** What the column is called. */
  readonly heading?: Label
  /** A window that they have left is still changing the record: what is shown may not stand there any more. */
  readonly isChanging?: true
  /** Something of their own waits there for a yes. */
  readonly isAsked?: true
}

/** What has a meaning together with the cell, and what stands there; also where the person cannot write it. */
function nearOf(
  queue: Queue,
  spot: CellSpot,
  spots: readonly CellSpot[],
  row: ReadRow,
): Pending['near'] {
  const key = spotKey(spot)
  const isGround = ({ field, item }: CellSpot): boolean =>
    item === undefined && spot.within?.includes(field) === true
  const written = spots.filter(
    (one) => spotKey(one) !== key && (isBeside(spot, one) || isWeighty(one) || isGround(one)),
  )
  const read = (spot.within ?? [])
    .filter((field) => !written.some((one) => isGround(one) && one.field === field))
    .map((field): CellSpot => ({ field, link: true }))
    .filter((one) => valueAt(row.values, one) !== undefined)
  return [...written, ...read].map((one) => {
    const also = comingTo(queue, row.id, spotKey(one))
    return { spot: one, plain: plainIn(row, one), ...(also.length === 0 ? {} : { also }) }
  })
}

/** What stands in the cell now, as the person sees it: their own value that is not saved yet, or what was read. */
function baseOf(queue: Queue, at: TypedAt, row: ReadRow | null): Base {
  const { record, spot, spots } = at
  const key = spotKey(spot)
  const read = row === null ? '' : plainIn(row, spot)
  const { stood: present = read } = at
  const near = row === null ? groundsAt(queue, record, spot) : nearOf(queue, spot, spots, row)
  const before = queue.findLast((one) => has(one, record, key) && standsIn(one, key).length > 0)
  const coming = comingTo(queue, record, key, before)
  const older = row === null || present === read ? {} : ({ isRowOlder: true } as const)
  if (before === undefined)
    return { near, version: row?.version ?? null, ...older, bases: distinct(present, ...coming) }
  const stands = distinct(...standsIn(before, key), ...coming)
  if (isAhead(before)) return { near, version: before.version, bases: stands }
  const version = row?.version ?? before.version
  return { near, version, ...older, bases: [present, ...stands] }
}

const distinct = (...plains: readonly string[]): readonly string[] => [...new Set(plains)]

/**
 * What this write says of what stands in the cell. Of one on its way: its own value. Of a listed one: all
 * that may stand there when nobody knows; nothing when it was refused, for then what was read stands there.
 */
function standsIn(one: Pending, key: string): readonly string[] {
  const cell = one.cells.find((other) => isAt(other, key))
  if (cell === undefined) return []
  if (isAhead(one)) return [plainOf(cell.value)]
  if (one.request !== null) return [plainOf(cell.value), ...cell.bases]
  return cell.bases.length > 1 ? cell.bases : []
}

export interface NewWrite {
  readonly id: string
  readonly now: number
}
export const fresh = { request: null, tries: 0, faults: 0, notBefore: 0, clashes: 0, trouble: null }

/** A text that was being typed when its cell went away. */
export const asLeftOpen = (one: Pending): Pending => ({
  ...one,
  phase: 'listed',
  trouble: { code: 'left_open' },
})

/** A cell that is still open though the person is elsewhere: a text in it is not thrown away. */
const leftOpen = (one: Pending): Queue => {
  if (one.phase !== 'box') return [one]
  return one.isTouched === true ? [asLeftOpen(one)] : []
}

/** Left out: whichever view it is in. */
export const withoutOpen = (queue: Queue, view?: string): Queue =>
  queue.flatMap((one) => (view === undefined || one.view === view ? leftOpen(one) : [one]))

/** Something is done in this table: a cell that is still open in another one was left. */
const withoutBoxElsewhere = (queue: Queue, view: string): Queue =>
  queue.flatMap((one) => (one.view === view ? [one] : leftOpen(one)))

const numberOf = (row: ReadRow | null): Pick<Pending, 'number'> =>
  row?.key == null || row.key === '' ? {} : { number: row.key }

/** The cell is open: what stands in it now is what will be compared, however long that takes. */
export function opened(
  queue: Queue,
  at: TypedAt,
  row: ReadRow | null,
  { id, now }: NewWrite,
): Queue {
  const { bases, ...base } = baseOf(queue, at, row)
  const { record, view, spot } = at
  // Of a place it is asked about when that is called something else by the time the text is read.
  const { heading } = spot.slot === undefined ? {} : at
  return [
    // There is one in all the views together.
    ...withoutOpen(queue),
    {
      ...{ ...fresh, ...base, id, record, view, at: now, kind: 'update', phase: 'box' },
      ...numberOf(row),
      cells: [{ spot, text: '', bases, ...(heading === undefined ? {} : { heading }) }],
    },
  ]
}

/** The open cell has this text now. */
export const typedInto = (queue: Queue, text: string): Queue =>
  queue.map((one) =>
    one.phase === 'box'
      ? { ...one, isTouched: true, cells: one.cells.map((cell) => ({ ...cell, text })) }
      : one,
  )

/** Esc, or the cell was left as it was. */
export const withoutBox = (queue: Queue, view?: string): Queue =>
  queue.filter((one) => one.phase !== 'box' || (view !== undefined && one.view !== view))

export const withCells = (one: Pending, cells: readonly PendingCell[]): readonly Pending[] =>
  cells.length === 0 ? [] : [{ ...one, cells }]

/** The problem of the cell is gone: something else was typed there. */
const withoutListed = (queue: Queue, record: string, key: string): Queue =>
  queue.flatMap((one) =>
    one.phase === 'listed' && !isAhead(one) && has(one, record, key)
      ? withCells(
          one,
          one.cells.filter((cell) => !isAt(cell, key)),
        )
      : [one],
  )

/** Whom a cell with several links names, as far as that is known. */
const meantIn = ({ value, look }: Omit<PendingCell, 'bases'>): readonly string[] =>
  value === undefined ? (look?.parts ?? []).flatMap(({ id }) => id ?? []) : idsOf(value)

/**
 * What stood there for whoever typed it: of all that a box had in it that is said by `bases`. Where nobody knows which
 * of them it was, whatever was typed is a word of the person: one that is named was to come, any other to go.
 */
function linksUnder(under: PendingCell): readonly StandingLink[] | undefined {
  if (under.isChange === true) return under.links
  if (under.value === undefined && under.look === undefined) return undefined
  const [meant, stood] = [
    new Set(meantIn(under)),
    under.bases.map((one) => new Set(idsInPlain(one))),
  ]
  return [...new Set(stood.flatMap((one) => [...one]))]
    .filter((id) => !meant.has(id) || stood.every((one) => one.has(id)))
    .map((id) => ({ link: '', id }))
}

const madeOf = (cell: NewCell, before: readonly StandingLink[]): MadeOf => ({
  before,
  meant: meantIn(cell),
})

/** A change of a list says what `under` said too, as if that had never been written. */
export function ontoLinks<C extends NewCell>(cell: C, under: PendingCell | undefined): C {
  const stood = under === undefined ? undefined : linksUnder(under)
  if (cell.isChange !== true || cell.links === undefined || under === undefined) return cell
  if (stood === undefined) return cell
  const links = beneathBoth(madeOf(under, stood), madeOf(cell, cell.links))
  // It is told, and asked about, by all that it does.
  const text = under.isChange === true ? textOfBoth(under.text, cell.text) : cell.text
  return { ...cell, links, text }
}

/**
 * The same over one that was given up without an answer and is in the list: the box began with that, and what is not in
 * it any more the person has taken back. It may have been written.
 */
function overUnsure<C extends NewCell>(cell: C, queue: Queue, record: string): C {
  const key = spotKey(cell.spot)
  const unsure = queue.findLast((one) => one.phase === 'listed' && has(one, record, key))
  const before = unsure?.cells.find((one) => isAt(one, key))
  const stood = before === undefined ? undefined : linksUnder(before)
  if (cell.isChange !== true || cell.links === undefined || unsure?.request == null) return cell
  if (before === undefined || stood === undefined) return cell
  return { ...cell, links: beneathTaken(madeOf(before, stood), madeOf(cell, cell.links)) }
}

/** What stands there now is what the change of a list was to make of it. */
export const isDoneBy = (cell: PendingCell, row: ReadRow): boolean => {
  const { spot, value = null, links = [] } = cell
  const { add, remove } = ownLinkEdit(value, links, linksAt(row.values, spot))
  return add.length + remove.length === 0
}

/** A value takes the place of what was typed there before and is not on its way yet. */
const replaced = (one: Pending, cell: Omit<PendingCell, 'bases'>, now: number): Pending => {
  const key = spotKey(cell.spot)
  const before = one.cells.find((other) => isAt(other, key))
  const others = one.cells.filter((other) => !isAt(other, key))
  return {
    ...{ ...one, at: now, clashes: 0 },
    ...(one.phase === 'lookup' ? { phase: 'waiting' } : {}),
    cells: [...others, { ...ontoLinks(cell, before), bases: before?.bases ?? [''] }],
  }
}

/** `links`: of a change (`isChange`), what was shown there when it was made. */
export type Typed = Pick<
  PendingCell,
  'text' | 'value' | 'shown' | 'look' | 'isChange' | 'links' | 'drops'
>

type Put = NewWrite & { readonly trouble?: Trouble | null }
/** Something was typed into a cell. `trouble`: it could not be read; then it is only listed. */
export const put = (
  queue: Queue,
  at: TypedAt,
  typed: Typed,
  row: ReadRow | null,
  write: Put,
): Queue =>
  withWhatGoes(queue, placed(queue, at, typed, row, write), at, (write.trouble ?? null) === null)

function placed(
  queue: Queue,
  at: TypedAt,
  typed: Typed,
  row: ReadRow | null,
  { id, now, trouble = null }: Put,
): Queue {
  const { record, spot, view, heading, isChanging = false } = at
  const overAsked = at.isAsked === true ? { isOverAsked: true as const } : {}
  const key = spotKey(spot)
  // The cell that is open is of its own table: another one may show something else there by now.
  const isBox = (one: Pending): boolean =>
    one.phase === 'box' && one.view === view && has(one, record, key)
  const box = queue.find(isBox)
  const boxCell = box?.cells[0]
  const { bases, ...base }: Base =
    box === undefined || boxCell === undefined
      ? baseOf(queue, at, row)
      : { near: box.near, version: box.version, bases: boxCell.bases }
  const isMany = spot.many === true && spot.link === true && row !== null
  const cell = overUnsure(
    {
      ...{ spot, ...(isMany ? { links: linksAt(row.values, spot) } : {}), ...typed },
      ...(heading === undefined ? {} : { heading }),
    },
    queue,
    record,
  )
  const isLookup = typed.look !== undefined && typed.value === undefined && trouble === null
  const others = queue.filter((one) => !isBox(one))
  const draft = draftIn(others, record)
  if (draft !== undefined) {
    const isKnown = !isLookup && trouble === null
    const waits = isKnown ? null : ({ id, phase: isLookup ? 'lookup' : 'listed', trouble } as const)
    return withoutBoxElsewhere(
      putInDraft(others, draft, { cell: { ...cell, bases }, waits, now }),
      view,
    )
  }
  // While the opening of the record is not on its way, what is typed belongs to it; not what cannot be
  // read: that would keep the record from being opened.
  const opening = others.find(
    (one) =>
      one.kind === 'create' &&
      one.record === record &&
      one.request === null &&
      trouble === null &&
      !isLookup,
  )
  if (opening !== undefined)
    return withoutBoxElsewhere(others, view).map((one) =>
      one === opening ? replaced(one, cell, now) : one,
    )

  // In this order: the half text of another table comes to the list now, nobody has seen it there yet.
  const rest = withoutBoxElsewhere(withoutListed(others, record, key), view)
  const last = rest.findLast(
    (one) => (isAhead(one) || one.phase === 'lookup') && has(one, record, key),
  )
  const isUnsent = last?.phase === 'waiting' || last?.phase === 'lookup'
  const instead = isUnsent && last.kind === 'update' && last.cells.length === 1 ? last : null
  // No rule writes the name of a record, a company or a person, nor goes by one; and what is emptied with it stands in
  // the write that has it (goes-with.ts).
  const isNamed = spot.link === true || instead?.cells[0]?.look !== undefined
  if (isLookup) {
    // Behind everything: what is typed beside it before now says where it is looked for.
    const [under] = instead?.cells ?? []
    const kept = under?.bases ?? bases
    const own = { id, record, view, ...numberOf(row) }
    // With the version of when those stood there: a page that is loaded again has nothing else to compare them by.
    const from = instead === null ? {} : { version: instead.version }
    const one = { ...fresh, ...base, ...from, ...own, at: now, kind: 'update' } as const
    return [
      ...rest.filter((other) => other !== instead),
      { ...one, phase: 'lookup', cells: [{ ...ontoLinks(cell, under), bases: kept }] },
    ]
  }
  if (trouble === null) {
    if (instead !== null && (isNamed || !isSeenBetween(rest, instead, cell)))
      return rest.map((one) =>
        one === instead ? { ...replaced(one, cell, now), ...overAsked } : one,
      )
    // Nothing was changed. When nobody knows what stands there it is sent all the same.
    // Of a default nothing was said: a rule may have put something else there, and this is typed.
    const isPreset = last?.cells.some((one) => isAt(one, key) && one.isPreset === true) === true
    // With something else of the record in between a rule may have written there by then, also over a value of their own:
    // one that a rule had put there just before it was not theirs.
    const isUnknown = isNamed ? mayChange(rest, record, last) : isFollowed(rest, record, last)
    const stands =
      isPreset || isUnknown || (last !== undefined && !isLive(last))
        ? []
        : last !== undefined
          ? standsIn(last, key)
          : isChanging
            ? []
            : bases
    const isText = last === undefined && isUnderText(row, spot)
    if (!isText && at.isAsked !== true && stands.length === 1 && stands[0] === plainOf(typed.value))
      return rest
  }
  // Nobody knows whether an undoing or a window has done its work: that it stands there already only the server can say.
  const isUnsure =
    isChanging || rest.some((one) => one.record === record && one.revert?.since !== undefined)
  const asked =
    isUnsure && bases.includes(plainOf(typed.value)) ? { isRowOlder: true as const } : {}
  return [
    ...rest,
    {
      ...{
        ...fresh,
        ...base,
        ...asked,
        ...overAsked,
        id,
        record,
        view,
        trouble,
        at: now,
        kind: 'update',
      },
      ...numberOf(row),
      phase: trouble === null ? 'waiting' : 'listed',
      cells: [{ ...cell, bases }],
    },
  ]
}

/** A row under the table, to be filled in. */
export const begun = (
  queue: Queue,
  { record, view }: Pick<TypedAt, 'record' | 'view'>,
  { cells, waits, info }: NewRow,
  { id, now }: NewWrite,
): Queue => {
  const row = { ...fresh, record, view, near: [], version: null, at: now }
  // Of some it is known who is meant, and only not yet what comes with them.
  const known = waits.map(({ cell }) => {
    const [part, ...more] = cell.look?.parts ?? []
    return cell.value !== undefined || part?.id === undefined || more.length > 0
      ? cell
      : { ...cell, value: part.id }
  })
  const all = [...cells, ...known]
  return [
    ...withoutBoxElsewhere(queue, view),
    {
      ...{ ...row, id, kind: 'create', phase: 'draft', draft: info },
      cells: foundTogether(cells, all).map((cell) => ({ ...cell, bases: [''] })),
    },
    ...waits.map(({ id: own, cell, trouble }): Pending => ({
      ...{ ...row, id: own, kind: 'update', trouble },
      phase: trouble === null ? 'lookup' : 'listed',
      near: groundsIn(all, cell.spot),
      cells: [{ ...cell, isCarried: true, bases: [''] }],
    })),
  ]
}
export type NewCell = Omit<PendingCell, 'bases'>
/** What came along and is no value: it is still to be looked up, or is as wrong as it was in the row before. */
export interface CarriedText {
  readonly cell: NewCell
  readonly trouble: Trouble | null
}
export interface NewRow {
  readonly cells: readonly NewCell[]
  readonly waits: readonly (CarriedText & { readonly id: string })[]
  readonly info: DraftInfo
}

/** A record that is to be opened with these values. */
export const opening = (
  queue: Queue,
  { record, view }: Pick<TypedAt, 'record' | 'view'>,
  cells: readonly (Typed & Pick<SpotValue, 'spot'>)[],
  { id, now }: NewWrite,
): Queue => [
  ...withoutBoxElsewhere(queue, view),
  {
    ...{ ...fresh, id, record, view, near: [], version: null, at: now },
    ...{ kind: 'create', phase: 'waiting' },
    cells: cells.map((cell) => ({ ...cell, bases: [''] })),
  },
]

/** What to do with a write whose turn it is, by what is known of the record. */
export type Decision =
  | { readonly is: 'send'; readonly version: number }
  /** It stands there already. */
  | { readonly is: 'drop' }
  | { readonly is: 'ask'; readonly asks: Asks }
  /** Somebody changed the record, and what stands in the cell is not told. */
  | { readonly is: 'closed' }

/** The highest there can be: no record has it, so the server answers with the record as it is. */
const NEVER_YET = 2_147_483_647

/**
 * `row`: as the table it was typed in has it; null when that is not known. `changes`: what this person has written: a
 * version of their own is no news to them.
 */
export function decide(one: Pending, row: ReadRow | null, changes: readonly OwnChange[]): Decision {
  const { kind, record, version, cells, near, clashes, isRowOlder = false } = one
  if (kind === 'create') return { is: 'send', version: 0 }
  // Nothing newer is known: the server compares, by the version the person saw.
  const seen = (version ?? 0) + (isRowOlder ? 1 : 0)
  const isKnown = row !== null && row.version >= seen
  // Of a change to a list the server is told which links go: those of a record that is not known nobody can name.
  const isList = cells.some(({ isChange }) => isChange === true)
  const compared = { is: 'send', version: isList ? NEVER_YET : (version ?? NEVER_YET) } as const
  // Said twice to be another one, as by a server that was set back to a backup: sent once more it is refused again.
  if (!isKnown) return clashes > 1 ? { is: 'ask', asks: 'again' } : compared
  if (!isTold(row, cells)) return clashes === 0 ? compared : { is: 'closed' }
  const isMine = (cell: PendingCell): boolean =>
    cell.isChange === true ? isDoneBy(cell, row) : plainIn(row, cell.spot) === plainOf(cell.value)
  // As it was before, or as the server has just said it is. What was read earlier does not say that much:
  // the server may have another value since, or one of this person's own of which nobody knows.
  const isAsBefore = ({ bases, value, isChange, spot }: PendingCell): boolean =>
    bases.length === 1 && bases[0] === (isChange === true ? plainIn(row, spot) : plainOf(value))
  const isText = cells.some(({ spot }) => isUnderText(row, spot))
  if (
    !isText &&
    one.isOverAsked !== true &&
    cells.every(isMine) &&
    !cells.some(({ spot }) => isWrittenSince(changes, row, spot, plainIn(row, spot))) &&
    (clashes > 0 || cells.every(isAsBefore))
  )
    return { is: 'drop' }
  // Of the version in which they have seen something newer they have not seen the rest.
  const from = row.version > seen ? version : seen
  const own = from === null ? null : ownSince(changes, { record, from, to: row.version })
  const isOwn = (spot: CellSpot): boolean => isOwnThere(own, spot, plainIn(row, spot))
  const isFree = (cell: PendingCell): boolean =>
    isMine(cell) || cell.bases.includes(plainIn(row, cell.spot)) || isOwn(cell.spot)
  if (!cells.every(isFree)) return { is: 'ask', asks: 'cell' }
  if (clashes > 1) return { is: 'ask', asks: 'again' }
  const isMoved =
    near.some(
      ({ spot, plain, also = [] }) =>
        ![plain, ...also].includes(plainIn(row, spot)) && !isOwn(spot),
    ) ||
    (version !== null && own === null && cells.some(({ spot }) => isWeighty(spot)))
  return isMoved ? { is: 'ask', asks: 'beside' } : { is: 'send', version: row.version }
}
