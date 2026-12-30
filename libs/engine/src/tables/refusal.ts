/** Why a change of a table is refused (decision 0031 §5). The codes are those of the answer. */
import type { Label } from '../access/column-names.ts'
import type { RemovalKind } from './field-places.ts'
import type { TakenIn } from './names.ts'

export interface RemovalPlace {
  readonly kind: RemovalKind
  /** As the validator says it; the names of what is there are the caller's to add. */
  readonly where: string
  /**
   * What the name of the place alone would not tell: the row a table begins with, the only field of a part of a form, a
   * column that was taken away itself.
   */
  readonly part?: 'new_row' | 'section' | 'archived'
}

export type TableRefusal =
  /** The request is not a column, or the place it names is not one of the table. */
  | {
      readonly code: 'validation_failed'
      readonly problems: readonly { readonly at: string; readonly rule: string }[]
    }
  /** There is no such table, or nothing is typed into its cells. */
  | { readonly code: 'not_found' }
  /** Another column of the same records looks the same, or one of a table that shows this one past a link. */
  | {
      readonly code: 'column_name_taken'
      readonly takenIn: TakenIn
      /** Of places, where several names are sent: which of them, as `problems` says it. */
      readonly at?: string
    }
  | { readonly code: 'table_full'; readonly limit: number }
  /** Another option of the list would be taken for this one, or this one for it. */
  | {
      readonly code: 'option_name_taken'
      /** Which of the names that were sent, as `problems` says it. */
      readonly at: string
      /** The other one can be chosen; one that cannot is turned on again rather than added once more. */
      readonly isOpen: boolean
      /** What the other one is called. */
      readonly like: Label
    }
  | { readonly code: 'options_full'; readonly limit: number }
  /** The link would have more places than a table can be read with. */
  | { readonly code: 'places_full'; readonly limit: number }
  /** The program or a rule writes something in the group, or rules read it. */
  | { readonly code: 'group_not_open' }
  /** Not valid by the rules of today before the change either: the project keeps what it was installed with. */
  | { readonly code: 'definition_outdated' }
  /** The definition would not be valid. For the log: code and place alone. */
  | {
      readonly code: 'column_rejected'
      readonly problems: readonly { readonly code: string; readonly where: string }[]
    }

export type TableRefusalCode = TableRefusal['code']
export type Refused = { readonly ok: false } & TableRefusal

/** Of a column that is to be taken away alone: the project needs it. All that uses it, not the first of it. */
export interface NotRemovable {
  readonly ok: false
  readonly code: 'column_not_removable'
  readonly places: readonly RemovalPlace[]
}

/** Of the last place of a link that is to be taken away: as of a column. */
export interface PlaceNotRemovable {
  readonly ok: false
  readonly code: 'place_not_removable'
  readonly places: readonly RemovalPlace[]
}

/** Of options that are to be closed: the project names them. All of them, with all that names each. */
export interface NotClosable {
  readonly ok: false
  readonly code: 'option_not_closable'
  readonly options: readonly { readonly option: string; readonly places: readonly RemovalPlace[] }[]
}

export const refused = (refusal: TableRefusal): Refused => ({ ok: false, ...refusal })

export const invalid = (at: string, rule: string): Refused =>
  refused({ code: 'validation_failed', problems: [{ at, rule }] })
