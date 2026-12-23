// What a record table is drawn from (decision 0021, section 4): the view as the server gives it to
// this person, and its rows (decision 0019, section 1). The table knows no record type, field or
// package: every name and kind of value comes with these.

/** A text for each language of the project. */
export type Label = Readonly<Record<string, string>>

/** Why the cells of a column are empty in every row: this part of the program does not work yet. */
export type Later = 'computed' | 'steps'

export interface GridColumn {
  /** Where the value stands, as the view writes it; also the name of the column. */
  readonly path: string
  /** Under the upper heading; alone it may not say enough ("Report no"). */
  readonly label: Label
  /** Wherever the column stands by itself ("RT, Report no"). */
  readonly name: Label
  readonly type: string
  /** The heading over this column and its neighbours of the same id. */
  readonly top?: { readonly id: string; readonly label: Label } | undefined
  /** Stays at the left while the table scrolls sideways. */
  readonly frozen?: boolean | undefined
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

export interface GridView {
  readonly id: string
  readonly label: Label
  /** In the order they are drawn, before anybody changes it. */
  readonly columns: readonly GridColumn[]
  readonly lists: Readonly<Record<string, readonly GridOption[]>>
}

export interface GridRow {
  readonly id: string
  readonly version: number
  readonly key: string
  /** As they came, not as they are written: editing needs them (decision 0021, section 2). */
  readonly values: Readonly<Record<string, unknown>>
  /** Fields this person may not see on this row only. */
  readonly closed: readonly string[]
  /** The number it was found by, in its parts, when that is one it had before. */
  readonly oldKey?: readonly (string | { readonly other: true })[]
}

export interface RowRange {
  readonly offset: number
  readonly limit: number
}

export interface RowPage {
  readonly rows: readonly GridRow[]
  readonly hasMore: boolean
}

/** Null: it could not be read; trying again may help. 'busy': the server had no place for the question. */
export interface RowSource {
  readonly rows: (range: RowRange) => Promise<RowPage | 'busy' | null>
  readonly count: () => Promise<number | null>
}
