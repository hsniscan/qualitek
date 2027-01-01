import type { Label } from '../types.ts'
import type { CellSpot } from './cell-spot.ts'
import type { PendingCell } from './pending.ts'
import {
  deletes,
  unnamed,
  type Judged,
  type OtherType,
  type Step,
  type Way,
  type WindowDid,
} from './steps.ts'
import type { UndoCode } from './undo-codes.ts'

// What is told of the last press on "Undo" or "Redo" (decision 0029, sections 2 and 4): the values themselves; the
// sentence is made of them in undo-text.ts.

/** What stood or stands in a cell: as a row has it, or as somebody typed it. */
export type Shown =
  /** `misfit`: the value is empty, and a text of an upload stands there. */
  | { readonly value: unknown; readonly misfit?: string }
  | { readonly typed: Pick<PendingCell, 'text' | 'value' | 'shown' | 'look'> }
export interface NoticeCell {
  readonly spot: CellSpot
  readonly from?: Shown
  readonly to?: Shown
}
/** What is told of the last press, until something else is typed, undone or done again. */
export interface Notice {
  /** Another one for another press. */
  readonly id: string
  readonly way: Way
  readonly view: string
  /** Null: the rights have changed since, and nothing is named any more. */
  readonly record: string | null
  /** What the record is called, for a table that does not know it. */
  readonly name?: string
  /** What the columns of its cells are called, by their spots, for a table that has none of them. */
  readonly headings?: ReadonlyMap<string, Label>
  readonly done: readonly NoticeCell[]
  /**
   * It was undone, and what stands in the cell now is not what stood there before. `isKnown`: the undoing itself has
   * put that there; otherwise its answer was lost, and nobody knows whose it is.
   */
  readonly instead?: { readonly wasEmptied: boolean; readonly isKnown: boolean }
  /** Null: nothing has stayed as it was. */
  readonly stayed: {
    readonly code: UndoCode
    /** `to`: what stands there now. */
    readonly cells: readonly NoticeCell[]
  } | null
  /** It was about the record itself: its opening, or `of`. `isDone`: that is deleted now, or there again. */
  readonly opening?: { readonly isDone: boolean; readonly of?: 'deletion' | 'return' }
  /** No press has done it but a window: whether it was done `stayed` says. */
  readonly moved?: WindowDid
  /** It was about a value that is said to be right: how that is now, or was to be. */
  readonly judged?: Judged
  /** Said of so many records at once, more than one. */
  readonly many?: number
  /** The record is none of the table. */
  readonly of?: OtherType
  /** It was about the rules that were put to the records that stand; so many of those did not go back completely. */
  readonly rules?: { readonly step: string; readonly skipped: number }
  /** Presses behind it that were not worked off. */
  readonly passedOver: number
}

/** The record goes into the bin by the press, and does not come out of it. */
export const isDeleting = ({ way, opening }: Pick<Notice, 'way' | 'opening'>): boolean =>
  opening !== undefined && deletes(opening.of ?? 'opening', way)
/** Of the record itself, for a notice of the step. */
export const wholeOf = (
  kind: Step['kind'] | undefined,
  isDone: boolean,
): Pick<Notice, 'opening'> => {
  if (kind === 'deletion' || kind === 'return') return { opening: { isDone, of: kind } }
  return kind === 'opening' ? { opening: { isDone } } : {}
}

const isOfCells = (moved: WindowDid): moved is 'change' | 'approval' =>
  moved === 'change' || moved === 'approval'

/** What a window has done with a record. `code`: it was not done, or nobody knows. It is told as if done again: forward. */
export const movedNotice = (
  {
    id,
    view,
    record,
    name,
    many = 1,
  }: Pick<Notice, 'id' | 'view' | 'name'> & {
    readonly record: string
    readonly many?: number | undefined
  },
  moved: WindowDid,
  code?: UndoCode,
): Notice => ({
  ...{ id, view, record, moved, way: 'redo', done: [], passedOver: 0 },
  ...(name === undefined ? {} : { name }),
  ...(many > 1 ? { many } : {}),
  ...(code === undefined
    ? { stayed: null, ...wholeOf(isOfCells(moved) ? 'cell' : moved, true) }
    : { stayed: { code, cells: [] } }),
})

/** The rights changed: no value, no record and no column. */
export const forgottenNotice = (notice: Notice | null): Notice | null => {
  if (notice === null) return null
  const { id, way, view, stayed, passedOver, moved, many, rules, judged } = notice
  return {
    ...{ id, way, view, passedOver, record: null, done: [] },
    ...(moved === undefined ? {} : { moved }),
    ...(many === undefined ? {} : { many }),
    ...(rules === undefined ? {} : { rules }),
    ...(judged === undefined ? {} : { judged: unnamed(judged) }),
    stayed: stayed === null ? null : { ...stayed, cells: [] },
  }
}
