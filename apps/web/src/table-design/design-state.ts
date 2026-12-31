import type { ApiError, ApiResult } from '../api/contract.ts'
import type {
  AddedColumn,
  AppliedColumn,
  ArchivedColumns,
  ArrangedColumns,
  ArrangeEffect,
  ColumnEffect,
  ColumnPage,
  DesignColumn,
  GroupEffect,
  LayoutColumn,
  LayoutCounts,
  ColumnRight,
  NewColumn,
  OptionsAsked,
  OptionsChanged,
  OptionsEffect,
  OpenColumn,
  PlacesAsked,
  PlacesChanged,
  PlacesEffect,
  RenamedColumn,
  RenameEffect,
  StandingColumn,
  StandingEffect,
  TableDesign,
  TableLayout,
} from '../api/views-client.ts'
import type { Arrangement } from '../grid/columns/arrangement.ts'
import type { GridColumn, Label } from '../grid/types.ts'
import { isTyped, typedText, type ColumnDraft, type Wrong } from './column-draft.ts'
import { draftOf, isSameDraft, type LayoutAct, type LayoutDraft } from './layout-draft.ts'
import type { OpenedRole } from './opening.ts'
import { newPlaces, type LinkPlace, type PlaceRule, type PlacesDraft } from './places-draft.ts'
import { newOnes, type ListOption, type OptionRule, type OptionsDraft } from './options-draft.ts'

// What "Tabloyu düzenle" knows and what is said of it (decision 0031); what it does is in design-run.ts.

/**
 * `archived`: the columns that were taken away; `name`: another name for one that comes back; `layout`: the order of the
 * columns, and which of them start hidden; `lists`: which ready list a new column takes its options from; `options`: the
 * options of the column whose page they came from; `places`: those of a link.
 */
export type Stage =
  | 'list'
  | 'form'
  | 'lists'
  | 'column'
  | 'options'
  | 'places'
  | 'archived'
  | 'name'
  | 'layout'
  | 'effect'
export type Work =
  | 'asking'
  | 'adding'
  | 'renaming'
  | 'archiving'
  | 'restoring'
  | 'arranging'
  | 'saving_options'
  | 'saving_places'
  | 'undoing'

/** In place of a column of the list: the way to those that were taken away. */
export const ARCHIVED = 'page:archived'
/** The same: the way to the order of the columns. */
export const LAYOUT = 'page:layout'
/** The same on the form: the way to the ready lists. */
export const LISTS = 'page:lists'

/** What is asked for, one thing at a time: the same one is asked for again under the same id. */
export type Change =
  /** `open`: to which roles outside the house; it goes only with the agreement. */
  | {
      readonly is: 'add'
      readonly column: NewColumn
      readonly open: readonly OpenColumn[]
      /** The group it goes in; left out: it is a column of the table itself. */
      readonly group?: string
    }
  | { readonly is: 'rename'; readonly field: string; readonly label: string }
  | { readonly is: 'archive'; readonly field: string }
  /** `label`: only where its own name is taken by now. */
  | { readonly is: 'restore'; readonly field: string; readonly label?: string }
  /** Of the whole table: every column that can be moved, and those that start hidden. */
  | ({ readonly is: 'arrange' } & LayoutDraft)
  /** Of the list the column takes its values from. */
  | ({ readonly is: 'options'; readonly field: string } & OptionsAsked)
  /** Of all places of a link, by their number. */
  | ({ readonly is: 'places'; readonly field: string } & PlacesAsked)

export type Said =
  | { readonly is: 'wrong'; readonly wrong: Wrong }
  | {
      readonly is: 'refused'
      readonly by: Work
      readonly error: ApiError
      /** What was asked for. */
      readonly of?: Change['is']
    }
  /** No answer came: it may have been done. The same request can be sent again, and is still done once. */
  | { readonly is: 'unknown'; readonly by: Exclude<Work, 'asking'> }
  /** Something else was changed after they were shown the summary: it is another one. */
  | { readonly is: 'again' }
  /** What they had opened to these roles cannot be given any more. `isAgain`: as with 'again'. */
  | {
      readonly is: 'unopened'
      readonly roles: readonly Pick<OpenedRole, 'role' | 'label'>[]
      readonly isAgain: boolean
    }
  /** What it was to stand beside is not there any more. */
  | { readonly is: 'moved' }
  /** The column they had before them is not in the table any more. */
  | { readonly is: 'gone' }
  /** The column they wanted back is not among those that were taken away any more. */
  | { readonly is: 'returned' }
  /** Everybody has the table like that already. */
  | { readonly is: 'as_it_is' }
  /** What they have done would leave no column in the table. */
  | { readonly is: 'last_shown' }
  /** Another name stands in the box: it would be gone with the page of the column. */
  | { readonly is: 'name_first' }
  /** Hidden on their own screen, and in the table for everybody all the same: no new record can do without them. */
  | { readonly is: 'opened'; readonly columns: readonly LayoutColumn[] }
  /** The table has become another one under what they had arranged, which was carried over to it. */
  | { readonly is: 'carried' }
  /** Something is wrong with the options. `option`: the row it is said of; null: all of them. */
  | {
      readonly is: 'option'
      readonly option: string | null
      readonly rule: OptionRule | 'same' | 'refused'
      readonly limit?: number
    }
  /** Something is wrong with the places. `row`: a number, or the id of a new one; left out: all of them. */
  | {
      readonly is: 'place'
      readonly rule: PlaceRule | 'same'
      readonly row?: string
      readonly part?: 'group' | 'label'
      /** With 'taken': it says where the name is. */
      readonly error?: ApiError
    }
  /** Something they wanted of these places cannot be done any more. */
  | { readonly is: 'place_lost'; readonly names: readonly string[] }
  /** A name another option has, or would be mistaken for: `like`. */
  | {
      readonly is: 'option_taken'
      readonly option: string | null
      readonly isOpen: boolean
      readonly like: Label
    }
  /** They were to be turned off, and something names them: they stay on. */
  | { readonly is: 'option_kept'; readonly names: readonly string[] }
  /** What was changed of these goes: they are not there any more. `isAgain`: as with 'again'. */
  | { readonly is: 'option_lost'; readonly names: readonly string[]; readonly isAgain: boolean }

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
  /** The definition `page` was read from. */
  readonly readWith?: string | undefined
  readonly isReading: boolean
  readonly unread: ApiError | null
}

export type ArchivedColumn = ArchivedColumns['columns'][number]
/** The columns that were taken away, once somebody looks at them. */
export interface ArchiveSeen {
  /** As it was read last; null: not yet, or it could not be. */
  readonly list: ArchivedColumns | null
  readonly isReading: boolean
  readonly unread: ApiError | null
}
/** The one that is to come back. */
export interface ReturningSeen {
  readonly of: ArchivedColumn
  /** Its name in their language, when it was taken away. */
  readonly given: string
  /** What stands in the box, where it has to be called something else. */
  readonly name: string
  /** They were asked for another name. */
  readonly isNaming: boolean
}

/** Another order for everybody, once somebody looks at it. */
export interface ArrangingSeen {
  /** The table it was begun from, or was carried over to. */
  readonly layout: TableLayout
  readonly draft: LayoutDraft
  /** It was carried over, and they have not been told yet. */
  readonly isCarried: boolean
}

/** The places of a link, once somebody is at them. */
export interface PlacesSeen {
  readonly draft: PlacesDraft
  /** As they were when the draft was begun, or was carried over to them; null: nothing was changed yet. */
  readonly items: readonly LinkPlace[] | null
}

/** The options of the column, once somebody changes them. */
export interface OptionsSeen {
  readonly draft: OptionsDraft
  /** As they were when the draft was made, or was carried over to them. */
  readonly items: readonly ListOption[]
  /** What was lost then, and they have not been told yet. */
  readonly lost: readonly string[]
}

export type Undo = NonNullable<TableDesign['undo']>

export interface Done {
  readonly was:
    | 'added'
    | 'renamed'
    | 'archived'
    | 'restored'
    | 'arranged'
    | 'options_changed'
    | 'places_changed'
    | 'undone'
  /** Of what kind it was, or that which was undone. */
  readonly kind: Undo['is']
  readonly label: Undo['label']
  /** Of another name: the one of before. */
  readonly old: Undo['label'] | null
  /** Of another arrangement: of how many columns it was. */
  readonly counts?: LayoutCounts | undefined
  readonly field: string
  readonly patchId: string
  /** Of another arrangement: the columns that stand elsewhere now. */
  readonly moved?: readonly string[]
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
  /** The ready list they are at, on the page of these; null: none. */
  readonly picking: string | null
  /** The roles outside the house the new column is opened to; it stays while they go back to the form. */
  readonly open: readonly OpenedRole[]
  /** On the last page, and only there. */
  readonly effect:
    | ColumnEffect
    | GroupEffect
    | RenameEffect
    | StandingEffect
    | ArrangeEffect
    | OptionsEffect
    | PlacesEffect
    | null
  /** Null: none is open. */
  readonly column: ColumnSeen | null
  /** Null: they are not looking at what was taken away. */
  readonly archive: ArchiveSeen | null
  readonly returning: ReturningSeen | null
  /** Null: they are not at the order of the columns; also where one column is hidden from its own page. */
  readonly arranging: ArrangingSeen | null
  /** Null: they are not at the options of a column. */
  readonly options: OptionsSeen | null
  /** Null: they are not at the places of a link. */
  readonly places: PlacesSeen | null
  /** The heading whose group the new column goes in; null: in the table itself. */
  readonly group: DesignColumn | null
  /** The place in the list, or the column of those taken away, whose page they come back from. */
  readonly from: string | null
  readonly work: Work | null
  /** The server is taken up with somebody else's change: it is asked again by itself. */
  readonly isWaiting: boolean
  readonly said: Said | null
  /** What was done here last, for as long as nothing else has become the last change of the project. */
  readonly done: Done | null
  /**
   * What was added here last and was not taken back here: a column, one in a group (`group.field`), or places of a link
   * by the paths the table has them under.
   */
  readonly added: readonly string[]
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
  readonly counts?: Done['counts']
  /** What the button takes back; null: there is none. */
  readonly undo: Undo | null
  /** It cannot be taken back, for something is written in it: the place of the column, which can be taken away. */
  readonly remove: string | null
}

const isSameLabel = (one: Undo['label'], other: Undo['label']): boolean =>
  Object.entries(one).every(([language, text]) => other[language] === text)
/** The list without a column that is gone, until it is read anew. */
export const withoutColumn = (design: TableDesign, field: string): TableDesign => ({
  ...design,
  places: design.places.filter(({ after }) => after !== field),
  columns: design.columns.filter((one) => one.field !== field),
})

/** Among the columns of the same records no two have one name. */
const removable = (
  { columns, isOutdated }: TableDesign,
  { is, isUsed, label, isInGroup }: Undo,
): string | null =>
  // Where an option or a place was added the column was there before; of a group none can be taken away.
  is === 'add' && isInGroup !== true && isUsed && !isOutdated
    ? (columns.find((one) => one.isCustom && one.field !== null && isSameLabel(one.label, label))
        ?.place ?? null)
    : null

/**
 * The change that is told of. Where one can be taken back it is that one and no other: the name and the button are of
 * one change, whatever was done here before.
 */
export function changeOf({ design, done }: DesignSeen): ChangeShown | null {
  const undo = design?.undo ?? null
  if (design !== null && undo !== null) {
    const isOwn = done !== null && done.was !== 'undone' && done.patchId === undo.patchId
    const { is: kind, label, was: old = null, counts } = undo
    const remove = removable(design, undo)
    return { is: isOwn ? done.was : 'last', kind, label, old, counts, undo, remove }
  }
  if (done === null) return null
  const { was: is, kind, label, old, counts } = done
  return { is, kind, label, old, counts, undo: null, remove: null }
}

/** Asked for once to hear what it would do, and once more to do it. */
export interface AskedOf {
  readonly id: string
  readonly baseVersionId: string
  readonly confirmed: boolean
}

export interface DesignRunOptions {
  readonly read: () => Promise<ApiResult<TableDesign>>
  readonly add: (
    asked: AskedOf & { readonly column: NewColumn; readonly open?: readonly OpenColumn[] },
  ) => Promise<ApiResult<AddedColumn>>
  /** The same, in every item of a group. */
  readonly addToGroup: (
    asked: AskedOf & {
      readonly group: string
      readonly column: Omit<NewColumn, 'after'>
      readonly open?: readonly OpenColumn[]
    },
  ) => Promise<ApiResult<AddedColumn>>
  /** What the page of a column shows. */
  readonly column: (asked: {
    readonly baseVersionId: string
    readonly field: string
  }) => Promise<ApiResult<ColumnPage>>
  readonly rename: (
    asked: AskedOf & { readonly field: string; readonly label: string },
  ) => Promise<ApiResult<RenamedColumn>>
  readonly archive: (
    asked: AskedOf & { readonly field: string },
  ) => Promise<ApiResult<StandingColumn>>
  /** The columns that were taken away. */
  readonly archived: () => Promise<ApiResult<ArchivedColumns>>
  readonly restore: (
    asked: AskedOf & { readonly field: string; readonly label?: string },
  ) => Promise<ApiResult<StandingColumn>>
  readonly arrange: (asked: AskedOf & LayoutDraft) => Promise<ApiResult<ArrangedColumns>>
  readonly options: (
    asked: AskedOf & OptionsAsked & { readonly field: string },
  ) => Promise<ApiResult<OptionsChanged>>
  readonly places: (
    asked: AskedOf & PlacesAsked & { readonly field: string },
  ) => Promise<ApiResult<PlacesChanged>>
  readonly revert: (asked: {
    readonly id: string
    readonly patchId: string
  }) => Promise<ApiResult<AppliedColumn>>
  /** The name of a column in the language of the person. */
  readonly nameOf: (column: Pick<DesignColumn, 'label' | 'place'>) => string
  /** The table by now. */
  readonly columns: () => readonly GridColumn[]
  /** How they have it on their own screen by now. */
  readonly arrangement: () => Arrangement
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
  /** The same for the group whose heading they are at. */
  readonly beginInGroup: () => void
  readonly write: (part: Partial<ColumnDraft>) => void
  /** Opens the ready lists, from the form. */
  readonly showLists: () => void
  readonly pickList: (list: string) => void
  /** On the summary of a new column: what a role outside the house gets of it; null: nothing. */
  readonly openTo: (role: string, may: ColumnRight | null) => void
  /** Opens the page of a column. */
  readonly show: (place: string) => void
  /** What stands in the box of its name, or of the new one of a column that comes back. */
  readonly name: (name: string) => void
  /** Reads what its page shows, after an error. */
  readonly readColumn: () => void
  /** Asks what it would do: the new column, or the new name. From the ready lists: back to the form with the one they are at. */
  readonly next: () => void
  /** Asks what it would do to take away the column whose page they are on. */
  readonly remove: () => void
  /** The same from the list: over the page of the column, where they are led back to. */
  readonly takeAway: (place: string) => void
  /** Opens the list of those that were taken away. */
  readonly showArchived: () => void
  /** Reads that list, after an error. */
  readonly readArchived: () => void
  /** Asks what it would do to bring one back; for another name first, where its own is taken. */
  readonly bringBack: (field: string) => void
  /** Opens the order of the columns. */
  readonly showLayout: () => void
  /** Changes what stands there, and nothing else before it is agreed to. */
  readonly arrange: (act: LayoutAct) => void
  /** Opens the options of the column whose page they are on; a name that was typed there is let go. */
  readonly showOptions: () => void
  readonly writeOptions: (change: (draft: OptionsDraft) => OptionsDraft) => void
  readonly writePlaces: (change: (draft: PlacesDraft) => PlacesDraft) => void
  /** Asks what it would do to hide the column whose page they are on for everybody, or to show it again. */
  readonly turnForAll: () => void
  readonly agree: () => void
  /** From the summary to where it was asked for, from the options to the page of the column, from the ready lists to the form, and from the new name to the list. */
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

/** What the page of a column is asked for with; null: it has none to ask for. */
export const fieldOf = ({ field, places }: Pick<DesignColumn, 'field' | 'places'>): string | null =>
  field ?? places ?? null
/** The effect of a new column, of the table itself or in a group. */
export const isOfNew = (
  effect: NonNullable<DesignSeen['effect']>,
): effect is ColumnEffect | GroupEffect => !('kind' in effect) || effect.kind === 'group_field'
/** The effect of another name. */
export const isOfName = (effect: NonNullable<DesignSeen['effect']>): effect is RenameEffect =>
  'kind' in effect && effect.kind === 'rename'

/** What the page they are on is about, and what is on its way from it. */
export function kindOf(seen: DesignSeen): Change['is'] {
  const { effect, column, returning, arranging, options, places } = seen
  if (returning !== null) return 'restore'
  if (effect !== null && isOfNew(effect)) return 'add'
  if (effect !== null) return effect.kind
  if (options !== null) return 'options'
  if (places !== null) return 'places'
  if (arranging !== null) return 'arrange'
  return column === null ? 'add' : 'rename'
}

/** What they typed on the page they are on and would be missed; empty: nothing. */
export function typedIn({ draft, column, returning, options, places }: DesignSeen): string {
  if (places !== null)
    return [...Object.values(places.draft.names), ...newPlaces(places.draft)]
      .map(({ group = '', label = '' }) =>
        [group.trim(), label.trim()].filter((name) => name !== '').join(' '),
      )
      .filter((name) => name !== '')
      .join(', ')
  if (options !== null) {
    const { names } = options.draft
    return [...Object.values(names), ...newOnes(options.draft).map(({ name }) => name)]
      .map((name) => name.trim())
      .filter((name) => name !== '')
      .join(', ')
  }
  const box = returning ?? column
  if (box === null) return typedText(draft)
  const name = box.name.trim()
  return name === box.given.trim() ? '' : name
}
/** They have arranged the columns otherwise than everybody has them. */
export const isRearranged = ({ arranging }: DesignSeen): boolean =>
  arranging !== null && !isSameDraft(arranging.draft, draftOf(arranging.layout))
/** They have changed something of the options. */
const isOptioned = ({ options }: DesignSeen): boolean =>
  options !== null &&
  (['names', 'closed', 'opened'] as const).some(
    (part) => Object.keys(options.draft[part]).length > 0,
  )
const isPlaced = ({ places }: DesignSeen): boolean =>
  places !== null && (places.draft.removed !== null || Object.keys(places.draft.names).length > 0)
/** It does not go without a question. */
export const isKept = (seen: DesignSeen): boolean =>
  typedIn(seen) !== '' ||
  isTyped(seen.draft) ||
  seen.open.length > 0 ||
  isRearranged(seen) ||
  isOptioned(seen) ||
  isPlaced(seen) ||
  seen.isUnsettled
