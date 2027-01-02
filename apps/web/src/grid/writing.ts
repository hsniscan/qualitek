import type { ComponentType } from 'react'
import type { CellUse } from './cell-use.ts'
import type { CellContext } from './cell-value.ts'
import type { GridLayout } from './layout.ts'
import type { RowStore } from './row-store.ts'
import type { CellSpot } from './write/cell-spot.ts'
import type { Way } from './write/steps.ts'
import type { GridColumn, GridCreate, GridRow } from './types.ts'
import { isTyped, typingText, type EditWay, type Typing } from './typing.ts'

// What the table knows of writing (decision 0024, sections 1 and 4): only how it looks and where a key
// leads. What reads a text, keeps it and sends it comes after the table itself (write/kit.ts), so that
// nobody waits for it on the first page.

/** `type`: what stands there is written over, and an arrow goes to the next cell. `fix`: it is changed. */
export type EditMode = 'type' | 'fix'

/**
 * One edit of one cell, from its first key to its end: the object says which it is. `typed` and `onward`: what
 * was typed before its box was there. The text in the box is kept under it (write/cell-writes.ts).
 */
export interface EditStart extends Typing {
  readonly mode: EditMode
  /** Where Enter goes back to: the column the person began to type in, before they went on with Tab. */
  readonly run: string
  /** Opened with a finger: its box is not in the cell but in a sheet at the foot of the screen. */
  readonly isSheet?: true
  /** Come to from the sheet before it: the buttons lie where they lay, and are pressed as fast as anybody likes. */
  readonly isOnward?: true
  /** Opened on the page of a new row: what that row is called there. Enter says nothing of the row, its buttons do. */
  readonly ofRow?: string
  /** Opened on the card of a record: what is wrong is answered beside it. */
  readonly isInCard?: true
  /** More links than a box takes: they stand in a list, each with what takes it away. */
  readonly isList?: true
}

export interface CellOver {
  /** `carried`: in a new row, and nobody has typed it. */
  /** `undone`: what the person has just undone or done again there. */
  /** `asks`: no record has the number that was typed, and this person can open one with it. */
  readonly look:
    'saving' | 'waiting' | 'refused' | 'asks' | 'warned' | 'news' | 'carried' | 'undone'
  /** What stands there instead of the value: a text that could not be saved. */
  readonly text?: string
  /** Nothing is there, and a new record cannot do without. */
  readonly isMissing?: true
}

/** What is drawn over a row as it was read. */
export interface RowOver {
  /** With the values that wait to be saved. */
  readonly row: GridRow
  /** By the path of the column. */
  readonly cells: ReadonlyMap<string, CellOver>
  /** By their own change this person sees it no more, or it is deleted. */
  readonly isGone: boolean
  /** What is said beside its number; null: nothing. */
  readonly sign: string | null
  /** By the path of the column: that a value waits there for a yes, and which ("Onay bekliyor: ACC"). */
  readonly waits?: ReadonlyMap<string, string>
}

export interface CellEditorProps {
  readonly writes: GridWrites
  readonly context: CellContext
  readonly column: GridColumn
  /** As it was read. */
  readonly record: GridRow
  readonly start: EditStart
  /** It is written, or left as it was. Null: the person has gone elsewhere already; nothing moves. */
  readonly onEnd: (way: EditWay | null, typing?: Typing) => void
  /** Something was not taken, and this is why. */
  readonly onHint: (hint: Hint) => void
}

export interface CellTipProps {
  readonly writes: GridWrites
  readonly context: CellContext
  readonly column: GridColumn
  readonly record: GridRow
}
export interface OpenTipProps extends CellTipProps {
  readonly isOpen: boolean
  /** The sheet of the cell says it itself. */
  readonly isSheet: boolean
}

/** What waits for a yes in a cell. */
export interface WaitsNoteProps extends CellTipProps {
  /** Before the list of them is opened. */
  readonly onLeave?: () => void
  /** What the person had asked for is taken back: the button goes. */
  readonly onBack?: () => void
}

/** A value on the card of a record. */
export interface ValueWhyProps extends CellTipProps {
  readonly hint: Hint | null
  /** Its box is open over it. */
  readonly isOpen: boolean
  /** A button was pressed that goes with what it said. */
  readonly onAnswered: () => void
}

/** Why nothing happened: said under the table until the person goes on. */
export type Hint = Exclude<CellUse, 'open'> | 'required' | 'one_cell' | 'box_open'

/** Typed before its cell could be opened: into that one, and on from there. */
export interface TypedEarly {
  readonly text: string
  /** Where it began. */
  readonly column: GridColumn
}
/** Null: nothing was typed. */
export function typedInto(
  columns: readonly GridColumn[],
  path: string | null,
  typing: Typing,
): TypedEarly | null {
  const column = columns.find((one) => one.path === path)
  return column === undefined || !isTyped(typing)
    ? null
    : { text: typingText(typing).replace(/^[\s↵⇥]+|[\s↵⇥]+$/gu, ''), column }
}
/** It waited for its cell, and was let go of. */
export interface Lost extends TypedEarly {
  /** The cell is there, and this person may not write in it. */
  readonly isClosed: boolean
}

/**
 * Said also before what writing takes is there, until the person chooses another cell: what was typed and is in
 * no cell, a key that came too early or before its row (`row_lost`: and Esc leads back there no more), one on no
 * cell at all; that no more is kept, or taken at all.
 */
export type Early = Lost | 'not_ready' | 'row_coming' | 'row_lost' | 'no_cell' | 'full' | 'no_right'

export interface WriteStatusProps {
  readonly writes: GridWrites
  readonly context: CellContext
  /** The cell somebody stands on. */
  readonly active: { readonly record: GridRow; readonly column: GridColumn } | null
  readonly hint: Hint | null
  readonly isListOpen: boolean
  readonly onList: (isOpen: boolean) => void
  /** An answer has shown that what may be written is no longer what the rows say. */
  readonly onOutdated: () => void
  /** "Undo" or "Redo" was pressed. */
  readonly onStep: (way: Way) => void
  /** Null: there is no way to the cell that is spoken of. */
  readonly onGoTo: ProblemListProps['onGoTo'] | null
  /** That cell is not in sight. */
  readonly isMarkAside: boolean
  /** On the card of a record, over the whole screen: the question before a deletion is that of the table. */
  readonly isInCard?: true
  /** To a cell; null: there is none. */
  readonly wayTo: (at: Mark) => (() => void) | null
}

/** What stood in a cell once, as the history of its row tells it (decision 0029, section 5); as `write` of a column. */
export interface PastCell {
  readonly field: string
  readonly item?: string | undefined
  readonly slot?: number | undefined
  readonly old: unknown
  /** What stands there by the same history: the person has read it, and it is what is written over. */
  readonly now: unknown
}
/** `held`: something was typed there that is not saved; it is not written over unseen. */
export type RestoreUse = 'open' | 'held'

/** A value on the card of a record, whether the table has that or not. */
export interface ShownInCard {
  readonly type: string
  readonly record: string
  readonly spot: CellSpot
}

/** A cell that is spoken of under the table. */
export interface Mark {
  readonly record: string
  /** Its number, to look for it by. */
  readonly key: string
  readonly path: string
}

export interface ProblemListProps {
  readonly writes: GridWrites
  readonly context: CellContext
  readonly store: RowStore
  /** `key`: its number, to look for it by when it is not in the list as it is now. */
  readonly onGoTo: (at: Mark) => void
  /** Shows a value on the card it was written on; null: no card is opened here. */
  readonly onShow: ((at: ShownInCard) => void) | null
  /** What the records of a type are called; null: it is not known here. */
  readonly typeName: (type: string) => string | null
  /** Whether a record can be looked for by its number. */
  readonly canFind: boolean
  readonly onClose: () => void
}

/** The id of the text under a cell that says what is wrong with it: there is one at a time. */
export const TIP_ID = 'grid-cell-tip'

/** A new row, and the column where typing begins in it. */
export interface AddedRow {
  readonly row: GridRow
  readonly path: string
}

export interface NewRowPageProps {
  readonly writes: GridWrites
  readonly context: CellContext
  /** What one of the records is called, and the table. */
  readonly name: string
  readonly about: string
  readonly columns: readonly GridColumn[]
  readonly create: GridCreate
  readonly record: string
  /** The field that is marked, and whether those that are folded at first are open. */
  readonly path: string
  readonly isMoreOpen: boolean
  /** Told of where they are on it: drawn anew it begins there. */
  readonly onPlace: (place: {
    readonly record: string
    readonly path: string
    readonly isMoreOpen: boolean
  }) => void
  /** Those that stand under the list now. */
  readonly rows: () => readonly GridRow[]
  /** A window lies over it. */
  readonly isCovered: boolean
  /** On to another row. */
  readonly onRow: (record: string, path: string) => void
  /** `shown`: the row is to be seen in the table. */
  readonly onClose: (shown: string | null) => void
  /** To the list of what was not saved. */
  readonly onList: () => void
}

/** The writes of one person into one table. */
export interface GridWrites {
  readonly subscribe: (listener: () => void) => () => void
  /** Another object with every change. */
  readonly seen: () => unknown
  /** Null: as it was read. The same object for as long as nothing of it has changed. */
  readonly over: (row: GridRow) => RowOver | null
  /** Delete: `required` when it may not be empty. */
  readonly empty: (row: GridRow, column: GridColumn) => 'done' | 'required'
  /** Esc on a cell with a problem: what was typed there is not wanted. False: there was none. */
  readonly forget: (row: GridRow, column: GridColumn) => boolean
  /** This edit is over, or whichever is open; a text in it that was not written is listed. */
  readonly leave: (edit?: EditStart) => void
  /**
   * Another row under these. `given`: the button was pressed, and these are the values the table is filtered by; then
   * a row with nothing in it is the one that is there. Null: there is none to be had.
   */
  readonly addRow: (
    shown: readonly GridRow[],
    given: Readonly<Record<string, unknown>> | null,
  ) => AddedRow | null
  /** It is no record yet nor on its way to be one: where its number is a single cell it is filled in on a page. */
  readonly hasPage: (record: string) => boolean
  /** The row of the cell they are in: a new one is saved once they have left it. */
  readonly stand: (row: GridRow | null) => void
  /**
   * What the person did last here is undone, or what they undid last is done again. A box that is open is closed: what
   * was typed into it is then what is undone. `box_open`: nothing was done, for that would be lost.
   */
  readonly step: (way: Way) => 'done' | 'box_open'
  /** Whether what stood there can be written once more by this person, and is not there already; null: no. */
  readonly restorable: (row: GridRow, past: PastCell) => RestoreUse | null
  /** Writes it as if it was typed. The path of its column; null: it cannot be written by now. */
  readonly restore: (row: GridRow, past: PastCell) => string | null
  /** The cell that was undone last, or could not be, or the number of a record that is back; null: none. The same object while it is the same one. */
  readonly marked: () => Mark | null
  readonly CellEditor: ComponentType<CellEditorProps>
  readonly CellTip: ComponentType<OpenTipProps>
  readonly WriteStatus: ComponentType<WriteStatusProps>
  readonly ProblemList: ComponentType<ProblemListProps>
  /** What there is to say of a value on the card of a record, under it. */
  readonly ValueWhy: ComponentType<ValueWhyProps>
  readonly WaitsNote: ComponentType<WaitsNoteProps>
  /** Over the new rows. */
  readonly NewRowsBand: ComponentType<{ readonly context: CellContext }>
  /** A new row on a narrow screen (decision 0024, section 10.7). */
  readonly NewRowPage: ComponentType<NewRowPageProps>
}

/** The columns between which Tab goes, from one to the next that can be written. */
export function nextOpen(
  { columns }: GridLayout,
  isOpen: (at: number) => boolean,
  from: number,
  way: 1 | -1,
): number | null {
  for (let at = from + way; at >= 0 && at < columns.length; at += way) if (isOpen(at)) return at
  return null
}
