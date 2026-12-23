/**
 * What is wrong with a value (decision 0019 §1). A code and the place, never the value and never a sentence: the screen
 * has the words in both languages.
 */
export const FIELD_CODES = [
  'unknown_field',
  'field_read_only',
  'party_not_allowed',
  'required',
  'wrong_type',
  'too_long',
  'pattern',
  'too_small',
  'too_large',
  'too_many_decimals',
  'invalid_date',
  'unknown_option',
  'inactive_option',
  'duplicate',
  'too_many',
  'link_not_found',
  'link_malformed',
  'slot_out_of_range',
  'party_unknown',
  'user_unknown',
  'invisible_character',
  'key_empty',
  'key_too_long',
  'not_supported',
] as const
export type FieldCode = (typeof FIELD_CODES)[number]

export interface Place {
  /** As in a role's field list: field, group.field, link.extra_field, table.column. */
  readonly path: string
  /** The item of a group, the row of a table (its item, or the id of a free row), or a link that is there. */
  readonly item?: string
  /** Of a link or a row that is named for the first time: which one in its list of the request, from 0. */
  readonly index?: number
}

export interface FieldError extends Place {
  readonly code: FieldCode
}

export const errorAt = (place: Place, code: FieldCode): FieldError => ({ ...place, code })

const NAME = /^[a-z][a-z0-9_]{0,63}$/u

/** The name of a field nobody knows, as it is told: what could not be the name of one is not repeated. */
export const nameTold = (name: string): string => (NAME.test(name) ? name : '?')
