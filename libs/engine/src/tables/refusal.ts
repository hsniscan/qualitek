/** Why a change of a table is refused (decision 0031 §5). The codes are those of the answer. */
import type { TakenIn } from './names.ts'

export type TableRefusal =
  /** The request is not a column, or the place it names is not one of the table. */
  | {
      readonly code: 'validation_failed'
      readonly problems: readonly { readonly at: string; readonly rule: string }[]
    }
  /** There is no such table, or nothing is typed into its cells. */
  | { readonly code: 'not_found' }
  /** Another column of the same records looks the same, or one of a table that shows this one past a link. */
  | { readonly code: 'column_name_taken'; readonly takenIn: TakenIn }
  | { readonly code: 'table_full'; readonly limit: number }
  /** Not valid by the rules of today before the change either: the project keeps what it was installed with. */
  | { readonly code: 'definition_outdated' }
  /** The definition would not be valid. For the log: code and place alone. */
  | {
      readonly code: 'column_rejected'
      readonly problems: readonly { readonly code: string; readonly where: string }[]
    }

export type TableRefusalCode = TableRefusal['code']
export type Refused = { readonly ok: false } & TableRefusal

export const refused = (refusal: TableRefusal): Refused => ({ ok: false, ...refusal })
