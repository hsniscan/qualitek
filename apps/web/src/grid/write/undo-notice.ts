import type { CellSpot } from './cell-spot.ts'
import type { PendingCell } from './pending.ts'
import type { OtherType, Way } from './steps.ts'
import type { UndoCode } from './undo-codes.ts'

// What is told of the last press on "Undo" or "Redo" (decision 0029, sections 2 and 4): the values themselves; the
// sentence is made of them in undo-text.ts.

/** What stood or stands in a cell: as a row has it, or as somebody typed it. */
export type Shown =
  | { readonly value: unknown }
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
  readonly name?: string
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
  /** It was about the opening of the record. `isDone`: that is deleted now, or there again. */
  readonly opening?: { readonly isDone: boolean }
  /** The record is none of the table. */
  readonly of?: OtherType
  /** Presses behind it that were not worked off. */
  readonly passedOver: number
}

/** The rights changed: no value, no record and no column. */
export const forgottenNotice = (notice: Notice | null): Notice | null => {
  if (notice === null) return null
  const { id, way, view, stayed, passedOver } = notice
  return {
    ...{ id, way, view, passedOver, record: null, done: [] },
    stayed: stayed === null ? null : { ...stayed, cells: [] },
  }
}
