import type { FormDefinition, FormField } from '../form/types.ts'

// What a record table is drawn from (decision 0021, section 4): the view as the server gives it to
// this person, and its rows (decision 0019, section 1). The table knows no record type, field or
// package: every name and kind of value comes with these.

/** A text for each language of the project. */
export type Label = Readonly<Record<string, string>>

/** Why the cells of a column are empty in every row: this part of the program does not work yet. */
export type Later = 'computed' | 'steps' | 'uploads'

/** A record that is not there yet and can be opened from the cell its number was typed into (decision 0024, section 10). */
export interface CellOpens {
  /** The type of the record. */
  readonly type: string
  /** What one of them is called. */
  readonly label: Label
  /** Where the number goes. */
  readonly number: FormField
  /** The field for the record it stands on: the one the row names in the fields of `within`. */
  readonly on?: string | undefined
  /** What is asked beside the number. */
  readonly form: FormDefinition
  /** The company of whoever opens records of their own only; `locked`: they can name no other. */
  readonly preset?:
    | { readonly path: string; readonly value: string; readonly locked?: true | undefined }
    | undefined
}

/** What a cell takes, of a column this person types into; the names are those of grid/write/cell-spot.ts. */
export interface CellWrite {
  /** As in the list of fields of a role, and in `can.writable` of a row. */
  readonly field: string
  readonly item?: string | undefined
  readonly slot?: number | undefined
  /** The value is the id of a record. */
  readonly link?: true | undefined
  readonly many?: true | undefined
  readonly key?: true | undefined
  /** It says whose the row is; another company in the row does not. */
  readonly owner?: true | undefined
  readonly shares?: true | undefined
  /** The day of something that was done: one that is still to come is warned of, and kept all the same. */
  readonly happened?: true | undefined
  /** It cannot be emptied. */
  readonly required: boolean
  /** Only a new row takes it, or only one that is there. */
  readonly only?: 'create' | 'update' | undefined
  /** The links say something of their own, which no cell can take. */
  readonly through?: true | undefined
  /** Links of the same record that say among which records this one is looked for, by their fields. */
  readonly within?: readonly string[] | undefined
  readonly decimals?: number | undefined
  /** Of a number. */
  readonly min?: number | undefined
  /** Of a number; of a text its length. */
  readonly max?: number | undefined
  readonly pattern?: string | undefined
  /** Left out: this person opens no such record. */
  readonly opens?: CellOpens | undefined
}

export interface GridColumn {
  /** Where the value stands, as the view writes it; also the name of the column. */
  readonly path: string
  /** Under the upper heading; alone it may not say enough ("Report no"). */
  readonly label: Label
  /** Wherever the column stands by itself ("RT, Report no"). */
  readonly name: Label
  readonly type: string
  /** The heading over this column and its neighbours of the same id. */
  readonly top?:
    { readonly id: string; readonly label: Label; readonly short?: Label | undefined } | undefined
  /** Stays at the left while the table scrolls sideways. */
  readonly frozen?: boolean | undefined
  /** It starts hidden for everybody; whoever wants it shows it on their own screen. */
  readonly hidden?: true | undefined
  readonly unit?: string | undefined
  /** The option list the values of a choice come from. */
  readonly list?: string | undefined
  /** Only in a group that opens folded: whether the column is seen while it is. */
  readonly summary?: boolean | undefined
  /** What an empty cell says ("All"). */
  readonly emptyLabel?: Label | undefined
  readonly sort?: boolean | undefined
  readonly filter?: boolean | undefined
  readonly later?: Later | undefined
  /** Left out: this person types into no cell of it. */
  readonly write?: CellWrite | undefined
  /** Somebody has just added it here: it is told from the others at a glance. */
  readonly isAdded?: true | undefined
}

export interface GridOption {
  readonly id: string
  readonly label: Label
  /** Where several stand in one cell. */
  readonly short?: Label | undefined
  /** Free text of the definition; the ones the program knows become a tag. */
  readonly color?: string | undefined
  /** False: old records have it, and it cannot be chosen any more. */
  readonly active?: boolean | undefined
}

/** How a row is added under the table; the paths are those of columns. */
export interface GridCreate {
  /** What one of the records is called. */
  readonly label: Label
  /** What comes along from the row before; `with` goes when another record is linked there. */
  readonly carry: readonly {
    readonly path: string
    readonly with?: readonly string[] | undefined
    /** Of those the ones that begin with what the linked record has in its field `from`. */
    readonly gives?: readonly { readonly path: string; readonly from: string }[] | undefined
  }[]
  /** One more than in the row before. */
  readonly next?: string | undefined
  /** The server writes it when nothing is said; `locked`: and this person cannot say anything else. */
  readonly preset: readonly {
    readonly path: string
    readonly value: unknown
    readonly locked?: true | undefined
  }[]
  /** A rule fills it in: it neither comes along nor is taken from a filter. */
  readonly byRule?: readonly string[] | undefined
}

export interface GridView {
  readonly id: string
  readonly label: Label
  /** In the order they are drawn, before anybody changes it. */
  readonly columns: readonly GridColumn[]
  readonly lists: Readonly<Record<string, readonly GridOption[]>>
  /** What each rule says of a value that is to be looked at. */
  readonly doubts?: Readonly<Record<string, Label>> | undefined
  /** Left out: this person adds no row. */
  readonly create?: GridCreate | undefined
}

export interface Doubt {
  readonly path: string
  readonly rule: string
  /** This person may say that the value is right, and take that back. */
  readonly mayApprove?: true | undefined
}

export interface GridRow {
  readonly id: string
  readonly version: number
  readonly key: string
  /** As they came, not as they are written: editing needs them (decision 0021, section 2). */
  readonly values: Readonly<Record<string, unknown>>
  /** Fields this person may not see on this row only. */
  readonly closed: readonly string[]
  /** Texts of an upload that do not fit their fields, by the path of the column; the value there is empty. */
  readonly texts?: Readonly<Record<string, string>> | undefined
  /** Values that are fine and still to be looked at, each with the rule that says so. */
  readonly doubts?: readonly Doubt[] | undefined
  /** Those somebody has said to be right: they are not marked. */
  readonly approved?: readonly Doubt[] | undefined
  /** What this person may do with it; without it they write nothing into it. */
  readonly can?:
    | {
        readonly delete: boolean
        readonly assign: boolean
        /** Fields, as `write` of a column names them. */
        readonly writable: readonly string[]
      }
    | undefined
  /** Fields in which a change of a list waits, or was not saved (`isChange`): no box can take it. */
  readonly inRecord?: readonly string[]
  /** The number it was found by, in its parts, when that is one it had before. */
  readonly oldKey?: readonly (string | { readonly other: true })[]
  /** It stands under the list: `draft` is no record yet, `saved` was opened there, `deleted` too (row-name.ts). */
  readonly isNew?: 'draft' | 'saved' | 'deleted'
}

export interface RowRange {
  readonly offset: number
  readonly limit: number
}

export interface RowPage {
  readonly rows: readonly GridRow[]
  readonly hasMore: boolean
}

/**
 * What is written into the rows while they are read (decision 0024, section 4). A record that was written
 * may have left the list at the server, and stays where it is on screen.
 */
export interface RowWrites {
  /** To be taken before rows are asked for, and given with them. */
  readonly turn: () => number
  readonly saw: (rows: readonly GridRow[], turn: number) => void
  /** Records this person has written since. */
  readonly changedSince: (turn: number) => ReadonlySet<string>
  /** A cell is open, or waits to be saved. */
  readonly isWriting: () => boolean
  /** Under the list: rows that are being typed, and the records opened from them that a list read then has not. */
  readonly newRows?: (since: number) => readonly GridRow[]
  /** Records that have come back since, and are missing in a list that was read before. */
  readonly returnedSince?: (since: number) => readonly string[]
  /** Told when those may be others. */
  readonly subscribe?: (listener: () => void) => () => void
}

/** Null: it could not be read; trying again may help. 'busy': the server had no place for the question. */
export interface RowSource {
  readonly rows: (range: RowRange) => Promise<RowPage | 'busy' | null>
  readonly count: () => Promise<number | null>
  /** Not there: nobody writes into these rows. */
  readonly writes?: RowWrites
}
