import type { CellContext } from '../cell-value.ts'
import type { GridColumn } from '../types.ts'
import type { FilterValue } from './query.ts'

/** Something a filter can be set to, by the name it has for this person. */
export interface NamedOption {
  readonly id: string
  readonly label: string
}

export type OptionsQuestion =
  | { readonly field: string; readonly search: string }
  | { readonly field: string; readonly ids: readonly string[] }

/** Null: it could not be read. One that nobody waits for any more never answers. */
export type AskOptions = (
  asked: OptionsQuestion,
) => Promise<{ readonly options: readonly NamedOption[]; readonly hasMore: boolean } | null>

/** The name of an option; null: not one this person may be told; undefined: not known yet. */
export type NameOf = (field: string, id: string) => string | null | undefined

export interface EditorProps {
  readonly context: CellContext
  readonly field: GridColumn
  /** What the filter is set to; null: nothing. */
  readonly value: FilterValue | null
  readonly onValue: (value: FilterValue | null) => void
  /** Another number when it was cleared: also what is typed and is no value leaves the box. */
  readonly clearings: number
  readonly ask: AskOptions
  readonly nameOf: NameOf
  /** What a list showed keeps its name when it is chosen. */
  readonly onNames: (field: string, options: readonly NamedOption[]) => void
}
