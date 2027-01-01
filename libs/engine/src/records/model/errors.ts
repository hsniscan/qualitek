/**
 * What is wrong with a value (decision 0019 §1). A code and the place, never the value and never a sentence: the screen
 * has the words in both languages. One code says more, for it is a question to the person: `text_left`.
 */
import { LIMITS } from './limits.ts'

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
  /** Two links of the record say different things: the one stands on another record than the other points to. */
  'link_mismatch',
  'slot_out_of_range',
  /** A place of a link has another name than the request says it was typed under (place-text.ts). */
  'place_renamed',
  /** A text names more records than the request links: `left` says which would be gone (decision 0034 §4a). */
  'text_left',
  'party_unknown',
  'user_unknown',
  'invisible_character',
  'key_empty',
  'key_too_long',
  'not_supported',
  /** Of a whole record, without a name: it needs a value in a field the person does not see. */
  'closed_to_you',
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
  /** Only of `text_left`, and so only for whoever sees the field and its text: the parts of the text. */
  readonly left?: readonly string[]
}

export const errorAt = (place: Place, code: FieldCode): FieldError => ({ ...place, code })

/** `unseen`: the person does not see the field, so the error may not leave as it is (`refusal`). */
export interface Problem extends FieldError {
  readonly unseen?: true
}

export class WriteRefused {
  readonly ok = false
  /** For the answer. */
  readonly errors: readonly FieldError[]
  /** Private: a copy of this object, or its JSON, goes to the person and must not name such a field. */
  readonly #unseen: readonly Place[]

  constructor(errors: readonly FieldError[], unseen: readonly Place[]) {
    this.errors = errors
    this.#unseen = unseen
  }

  /** For the log and never for the answer: fields the person does not see that keep the record from being written. */
  forLog(): readonly Place[] {
    return this.#unseen
  }
}

const placeOf = ({ path, item, index }: Problem): Place => ({
  path,
  ...(item === undefined ? {} : { item }),
  ...(index === undefined ? {} : { index }),
})

/**
 * What is answered to these problems. First what the person can mend; a field that is not seen is told only when nothing
 * else is left, and then without its name and without how many there are: no answer before it says that there is one.
 */
export function refusal(problems: readonly Problem[]): WriteRefused {
  const seen = problems.filter(({ unseen }) => unseen !== true)
  const hidden = problems.filter(({ unseen }) => unseen === true).map(placeOf)
  const errors: readonly FieldError[] =
    seen.length > 0 ? seen.slice(0, LIMITS.errors) : [{ path: '', code: 'closed_to_you' }]
  return new WriteRefused(errors, hidden)
}

const NAME = /^[a-z][a-z0-9_]{0,63}$/u

/** The name of a field nobody knows, as it is told: what could not be the name of one is not repeated. */
export const nameTold = (name: string): string => (NAME.test(name) ? name : '?')
