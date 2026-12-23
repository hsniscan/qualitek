/**
 * What only the database knows of a checked request (decision 0019 §2, "Yazıcıya kalan"). The checks collect the
 * questions, so that the writer can answer those of many records with one query; settle.ts takes the answers.
 */
import type { FieldCode, Place } from './errors.ts'
import type { Missing } from './parts.ts'
import type { ValueField } from './types.ts'

interface Asked {
  readonly place: Place
  /** The error of a "no"; null: only `missing` says what is wrong then. */
  readonly code: FieldCode | null
  /** Fields that have no value then, each an error when it is asked for on this record. */
  readonly missing: readonly Missing[]
}

/** Each is asked so that "yes" lets the record be written. */
export type Question = Asked &
  (
    | { readonly of: 'party'; readonly id: string }
    /** Is it an active person of the project who may be named here? `roles`: one of them is needed; null: any. */
    | { readonly of: 'user'; readonly id: string; readonly roles: readonly string[] | null }
    /** Is the record there, not deleted, and seen by the person? */
    | { readonly of: 'link'; readonly type: string; readonly id: string }
    /** Is this one of the links that stand on the record? If not it is new. `slot`: in this place. */
    | { readonly of: 'stands'; readonly target: string; readonly slot: number | null }
    /** Has the field at most `max` links afterwards, hidden ones too? */
    | { readonly of: 'max'; readonly max: number }
    /** Is no record linked twice afterwards, hidden links too? */
    | { readonly of: 'once' }
    /** Has the field a link afterwards, hidden ones too? */
    | { readonly of: 'kept' }
  )

/** The question a value raises; null when it raises none, or stands on the record already. */
export function askOf(
  field: ValueField,
  value: unknown,
  standing: unknown,
  place: Place,
): Question | null {
  if (typeof value !== 'string' || value === standing) return null
  const asked = { id: value, place, missing: [] }
  if (field.type === 'party') return { of: 'party', code: 'party_unknown', ...asked }
  return field.type === 'user'
    ? { of: 'user', code: 'user_unknown', roles: field.roles, ...asked }
    : null
}
