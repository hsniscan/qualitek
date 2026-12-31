import { isWeighty, spotKey, type CellSpot } from './cell-spot.ts'
import { folded, isCarriedOnly, isDraft, type Draft } from './drafts.ts'
import { unwritten } from './goes-with.ts'
import { isUnsure, listed, withoutEmptying } from './pending-fate.ts'
import {
  fresh,
  isTypedCell,
  type Pending,
  type PendingCell,
  type Queue,
  type Trouble,
} from './pending.ts'

// A column that was taken out of the table, or closed to this person, while they were filling in a new row (decision
// 0024, section 5): the server refuses the row for it, and has written nothing. Only that cell comes apart from the row
// and is listed by itself, with what they typed; the row goes once more with all the rest. Plain data and functions.

/** The column is not there; or the last place of a link was taken away. */
const CODES = ['unknown_field', 'slot_out_of_range'] as const
type GoneCode = (typeof CODES)[number]
const goneCode = (code: string | undefined): GoneCode | undefined =>
  CODES.find((one) => one === code)

/**
 * Not where it says what the number of the record is, or whose it is: without that another record would be opened than
 * the one that was typed, and nobody would have looked. Such a row stays as it is until the person decides.
 */
const mayComeApart = ({ spot }: Pick<PendingCell, 'spot'>): boolean => !isWeighty(spot)
/** The column of the cell is gone, by what is said of it. */
export const isGoneFrom = ({ trouble }: Pick<Pending, 'trouble'>, spot: CellSpot): boolean =>
  goneCode(trouble?.code) !== undefined && mayComeApart({ spot })

/** A cell without its column, by itself: no row waits for it. */
export const isApart = ({ kind, phase, trouble, cells }: Pending): boolean =>
  kind === 'update' &&
  phase === 'listed' &&
  cells.every(({ spot }) => isGoneFrom({ trouble }, spot))

/** Places of the field in the order the request has them (`ask`, write-store.ts): the answer counts in that. */
export const placesSent = (
  { kind, cells }: Pick<Pending, 'kind' | 'cells'>,
  field: string,
): readonly PendingCell[] =>
  cells.filter(
    ({ spot, value = null, isFixed, isPreset }) =>
      spot.field === field &&
      spot.slot !== undefined &&
      isFixed !== true &&
      isPreset !== true &&
      !(kind === 'create' && value === null),
  )
/** The answer names the field; or, where all of a group is gone, the group and perhaps its item. */
const isOf = (
  { field, item, slot }: CellSpot,
  one: NonNullable<Trouble['fields']>[number],
  sent: Pending,
): boolean =>
  (field === one.path || field.startsWith(`${one.path}.`)) &&
  (one.item === undefined || one.item === item) &&
  (one.code !== 'slot_out_of_range' ||
    (one.index !== undefined && placesSent(sent, one.path)[one.index]?.spot.slot === slot))

export interface CameApart {
  readonly queue: Queue
  /** What the person had typed there: each is listed by itself. */
  readonly apart: readonly Pending[]
}

/**
 * Another drawing was typed into a row that was on its way, and what goes with it (goes-with.ts) was to be written in a
 * column that is gone. Nobody has typed that: it goes without a word, and the drawing is written with the rest.
 */
function withoutGoneEmpties(
  queue: Queue,
  one: Pending,
  unknown: NonNullable<Trouble['fields']>,
): CameApart | null {
  const isGone = (spot: CellSpot): boolean =>
    mayComeApart({ spot }) && unknown.some((field) => isOf(spot, field, one))
  if (one.request === null || one.empties?.some(isGone) !== true) return null
  const { empties = [], ...rest } = unwritten(queue, one)
  const left = empties.filter((spot) => !isGone(spot))
  const bare: Pending = { ...rest, ...fresh, empties: left, phase: 'waiting' }
  return { queue: withoutEmptying(queue, one, bare), apart: [] }
}

/**
 * A write was refused. Null: no cell comes apart from it, and it is refused as ever; so also where nothing the person
 * has typed would be left in a new row.
 */
export function cameApart(queue: Queue, one: Pending, { fields }: Trouble): CameApart | null {
  const unknown = (fields ?? []).filter(({ code }) => goneCode(code) !== undefined)
  if (!isDraft(one)) return withoutGoneEmpties(queue, one, unknown)
  if (one.request === null) return null
  const codeAt = (spot: CellSpot): GoneCode =>
    goneCode(unknown.find((field) => isOf(spot, field, one))?.code) ?? 'unknown_field'
  const gone = one.cells.filter(({ spot }) => unknown.some((field) => isOf(spot, field, one)))
  const rest = one.cells.filter((cell) => !gone.includes(cell))
  const isLeft = one.draft.isAccepted === true || rest.some(isTypedCell)
  if (gone.length === 0 || !gone.every(mayComeApart) || !isLeft) return null
  const draft = { ...one.draft, wasLeft: true } as const
  const row: Draft = { ...one, ...fresh, draft, phase: 'draft' }
  // An answer was lost before this one: it is asked anew, and the cells are told apart by an answer of its own.
  if (isUnsure(one)) return { queue: folded(swapped(queue, one, [row])), apart: [] }

  const { id: request } = one.request
  const typed = gone.filter(isTypedCell).map((cell): Pending => ({
    ...{ ...fresh, id: `${request} ${spotKey(cell.spot)}`, kind: 'update', phase: 'waiting' },
    ...{ record: one.record, view: one.view, at: one.at, version: null, near: [] },
    cells: [{ ...cell, bases: [''] }],
  }))
  const isGone = (spot: CellSpot): boolean =>
    gone.some((cell) => spotKey(cell.spot) === spotKey(spot))
  const { needs, number } = draft
  const left: Draft = {
    ...{ ...row, cells: rest },
    draft: {
      ...{ ...draft, needs: needs.filter((spot) => !isGone(spot)) },
      number: number !== null && isGone(number) ? null : number,
    },
  }
  // Something else may have been typed there since: only that is listed, once it is refused itself.
  const all = typed.reduce<Queue>(
    (now, cell) => listed(now, cell, { code: codeAt(cell.cells[0]?.spot ?? { field: '' }) }),
    swapped(queue, one, [left, ...typed]),
  )
  const ids = new Set(typed.map(({ id }) => id))
  return { queue: folded(all), apart: all.filter(({ id }) => ids.has(id)) }
}

const swapped = (queue: Queue, one: Pending, instead: readonly Pending[]): Queue =>
  queue.flatMap((other) => (other === one ? instead : [other]))

/** What only came along into such a cell is nobody's: it goes without a word. */
export const withoutGoneCarried = (queue: Queue): Queue =>
  queue.filter((one) => !(isApart(one) && isCarriedOnly(one)))
