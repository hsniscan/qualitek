import type { ApiError, ApiResult } from '../api/contract.ts'
import type {
  AddedColumn,
  AppliedColumn,
  ColumnEffect,
  ColumnPage,
  DesignColumn,
  NewColumn,
  RenamedColumn,
  RenameEffect,
  TableDesign,
} from '../api/views-client.ts'
import type { GridColumn } from '../grid/types.ts'
import { isTyped, type ColumnDraft, type Wrong } from './column-draft.ts'

// What "Tabloyu düzenle" knows and what is said of it (decision 0031); what it does is in design-run.ts.

export type Stage = 'list' | 'form' | 'column' | 'effect'
export type Work = 'asking' | 'adding' | 'renaming' | 'undoing'

/** What is asked for, one thing at a time: the same one is asked for again under the same id. */
export type Change =
  | { readonly is: 'add'; readonly column: NewColumn }
  | { readonly is: 'rename'; readonly field: string; readonly label: string }

export type Said =
  | { readonly is: 'wrong'; readonly wrong: Wrong }
  | { readonly is: 'refused'; readonly by: Work; readonly error: ApiError }
  /** No answer came: it may have been done. The same request can be sent again, and is still done once. */
  | { readonly is: 'unknown'; readonly by: Exclude<Work, 'asking'> }
  /** Something else was changed after they were shown the summary: it is another one. */
  | { readonly is: 'again' }
  /** What it was to stand beside is not there any more. */
  | { readonly is: 'moved' }
  /** The column they had before them is not in the table any more. */
  | { readonly is: 'gone' }

/** The column whose page they are on, or were before the summary. */
export interface ColumnSeen {
  /** As the list has it. */
  readonly of: DesignColumn
  /** Its name in their language, as it was read last. */
  readonly given: string
  readonly name: string
  /** They have typed in the box: what is there stays, whatever the column is called by then. */
  readonly isTouched: boolean
  /** What is read for it once it is opened; null: not yet, or it could not be. */
  readonly page: ColumnPage | null
  readonly isReading: boolean
  readonly unread: ApiError | null
}

type Undo = NonNullable<TableDesign['undo']>
/** A change this panel has words for. That a column was taken away or came back it has none for yet (6b-2, Adım 7). */
export type KnownUndo = Undo & { readonly is: 'add' | 'rename' }
export const isKnown = (undo: Undo): undo is KnownUndo => undo.is === 'add' || undo.is === 'rename'

export interface Done {
  readonly was: 'added' | 'renamed' | 'undone'
  /** Of what kind it was, or that which was undone. */
  readonly kind: KnownUndo['is']
  readonly label: Undo['label']
  /** Of another name: the one of before. */
  readonly old: Undo['label'] | null
  readonly field: string
  readonly patchId: string
}

export interface DesignSeen {
  readonly stage: Stage
  /** Another number: something else has come to stand where the person looks, and where they press. */
  readonly turn: number
  /** As it was read last; null: not yet. */
  readonly design: TableDesign | null
  readonly isReading: boolean
  /** Why it could not be read. */
  readonly unread: ApiError | null
  readonly draft: ColumnDraft
  /** On the last page, and only there. */
  readonly effect: ColumnEffect | RenameEffect | null
  /** Null: none is open. */
  readonly column: ColumnSeen | null
  /** The place in the list whose page they come back from. */
  readonly from: string | null
  readonly work: Work | null
  /** The server is taken up with somebody else's change: it is asked again by itself. */
  readonly isWaiting: boolean
  readonly said: Said | null
  /** What was done here last, for as long as nothing else has become the last change of the project. */
  readonly done: Done | null
  /** The column that was added here last and was not taken back here. */
  readonly added: string | null
  /** Nobody knows whether what was sent last was done. */
  readonly isUnsettled: boolean
  /** The server has said that they may change the table no more: nothing is left here that was read before. */
  readonly isShut: boolean
}

export interface ChangeShown {
  /** `last`: it was not made here a moment ago. */
  readonly is: Done['was'] | 'last'
  readonly kind: Done['kind']
  readonly label: Done['label']
  readonly old: Done['old']
  /** What the button takes back; null: there is none. */
  readonly undo: KnownUndo | null
}
/**
 * The change that is told of. Where one can be taken back it is that one and no other: the name and the button are of
 * one change, whatever was done here before.
 */
export function changeOf({ design, done }: DesignSeen): ChangeShown | null {
  const undo = design?.undo ?? null
  // Told as an added column it would be the wrong sentence, over a button that does something else.
  if (undo !== null && !isKnown(undo)) return null
  if (undo !== null) {
    const isOwn = done !== null && done.was !== 'undone' && done.patchId === undo.patchId
    const { is: kind, label, was: old = null } = undo
    return { is: isOwn ? done.was : 'last', kind, label, old, undo }
  }
  if (done === null) return null
  const { was: is, kind, label, old } = done
  return { is, kind, label, old, undo }
}

/** Asked for once to hear what it would do, and once more to do it. */
export interface AskedOf {
  readonly id: string
  readonly baseVersionId: string
  readonly confirmed: boolean
}

export interface DesignRunOptions {
  readonly read: () => Promise<ApiResult<TableDesign>>
  readonly add: (asked: AskedOf & { readonly column: NewColumn }) => Promise<ApiResult<AddedColumn>>
  /** What the page of a column shows. */
  readonly column: (asked: {
    readonly baseVersionId: string
    readonly field: string
  }) => Promise<ApiResult<ColumnPage>>
  readonly rename: (
    asked: AskedOf & { readonly field: string; readonly label: string },
  ) => Promise<ApiResult<RenamedColumn>>
  readonly revert: (asked: {
    readonly id: string
    readonly patchId: string
  }) => Promise<ApiResult<AppliedColumn>>
  /** The name of a column in the language of the person. */
  readonly nameOf: (column: DesignColumn) => string
  /** The table by now. */
  readonly columns: () => readonly GridColumn[]
  /** The column they were at when they asked for it. */
  readonly at: string | null
  /** The table is another one now, or may be. */
  readonly onChanged: () => void
  /** Another tab has signed in as somebody else: the panel goes at once, and it is asked who is here. */
  readonly onOtherPerson: () => void
}

export interface DesignRun {
  readonly seen: () => DesignSeen
  readonly subscribe: (listener: () => void) => () => void
  /** Reads what the panel opens with, again after an error. */
  readonly open: () => void
  readonly begin: () => void
  readonly write: (part: Partial<ColumnDraft>) => void
  /** Opens the page of a column. */
  readonly show: (place: string) => void
  /** What stands in the box of its name. */
  readonly name: (name: string) => void
  /** Reads what its page shows, after an error. */
  readonly readColumn: () => void
  /** Asks what it would do: the new column, or the new name. */
  readonly next: () => void
  readonly agree: () => void
  /** From the summary to what was typed. */
  readonly back: () => void
  /** Back to the list; what was typed is let go. */
  readonly drop: () => void
  /** Takes the last one back. `patchId`: of the change whose name they read; any other is left alone. */
  readonly undo: (patchId: string) => void
  /** The table was read anew. */
  readonly renewed: () => void
  /** The panel is closed: nobody waits for what is still asked. */
  readonly stop: () => void
}

/** The effect of another name, and not of a new column. */
export const isOfName = (effect: ColumnEffect | RenameEffect): effect is RenameEffect =>
  'kind' in effect

/** What they typed on the page they are on and would be missed; empty: nothing. */
export function typedIn({ draft, column }: DesignSeen): string {
  if (column === null) return isTyped(draft) ? draft.label.trim() : ''
  const name = column.name.trim()
  return name === column.given.trim() ? '' : name
}
/** It does not go without a question. */
export const isKept = (seen: DesignSeen): boolean => typedIn(seen) !== '' || seen.isUnsettled
