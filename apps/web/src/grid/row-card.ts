import type { GridRow } from './types.ts'
import type { PastCell, RestoreUse, ShownInCard } from './writing.ts'

// What the table and the card beside it know of each other (decision 0032, section 3). The card stands outside of the
// table and is drawn by whoever opens that: the table opens it, says when the person goes to another row, and tells
// what it knows of the record in it.

/** What stood in a cell once can be written again, by the table. */
export interface RowRestoring {
  /** Null: not by this person, not there, or it stands there. */
  readonly use: (past: PastCell) => RestoreUse | null
  readonly write: (past: PastCell) => void
}

/** From inside the table. `isBeside`: whoever has opened it goes on in the table. */
export type OpenCard = (record: GridRow, isBeside?: true) => void

/** A record as the table has it. */
export interface KnownRow {
  readonly id: string
  /** From 1, in the order the table has now. */
  readonly place: number
  /** Null: they are not counted yet. */
  readonly total: number | null
  /** As it is known by now, also by what this person has just written. */
  readonly version: number
  readonly isSaving: boolean
  /** It is deleted, or closed to them, by all that is known here; its row still says so. */
  readonly isGone: boolean
  /** Null: nothing is written here, or not yet. */
  readonly restoring: RowRestoring | null
  /** One row up or down, in the column they are in; the focus stays where it is. Null: there is none. */
  readonly onUp: (() => void) | null
  readonly onDown: (() => void) | null
}

/** All of them keep their identity for as long as they do the same. */
export interface RowCard {
  /** The record in the card now, of whichever type; null: no card is open. */
  readonly record: string | null
  /** That is one a row leads to, and the person is still in their row. */
  readonly isLinked: boolean
  /** It takes a part of the room of the table, and does not lie over it. */
  readonly isBeside: boolean
  /** `isHistory`: at its history. `isLed`: whoever has opened it goes on in it; otherwise in the table. */
  readonly onOpen: (record: GridRow, isHistory: boolean, isLed: boolean) => void
  /**
   * The person has gone to another row of the table; `isAgain`: along the one they are in, while another record is in
   * the card.
   */
  readonly onRow: (record: GridRow, isAgain: boolean) => void
  /** Whenever what the table knows of `record` is something else; null: it is not in the table. */
  readonly onKnown: (known: KnownRow | null) => void
  /** To a value that was written on a card and not saved, on the card of its record; the focus goes there. */
  readonly onShow: (at: ShownInCard) => void
  /** What the records of a type are called, as far as a card of one was opened here; null: it is not known. */
  readonly typeName: (type: string) => string | null
}
