/**
 * What only the database knows of a checked value: whether the party, the person or the record is there and may be
 * named. The checks collect the questions, so that one query can answer those of a whole request.
 */
import { errorAt } from './errors.ts'
import type { FieldCode, FieldError, Place } from './errors.ts'
import type { ValueField } from './types.ts'

export type Ask = { readonly place: Place; readonly id: string } & (
  | { readonly of: 'party' }
  /** `roles`: one of them is needed; null: any. */
  | { readonly of: 'user'; readonly roles: readonly string[] | null }
  | { readonly of: 'link'; readonly type: string }
)

/** The question a value raises; null when it raises none, or stands on the record already. */
export function askOf(field: ValueField, value: unknown, now: unknown, place: Place): Ask | null {
  if (typeof value !== 'string' || value === now) return null
  if (field.type === 'party') return { of: 'party', id: value, place }
  return field.type === 'user' ? { of: 'user', id: value, roles: field.roles, place } : null
}

const REFUSED: Readonly<Record<Ask['of'], FieldCode>> = {
  party: 'party_unknown',
  user: 'user_unknown',
  link: 'link_not_found',
}

/** The errors of the questions `answer` says no to. */
export const refusedAsks = (
  asks: readonly Ask[],
  answer: (ask: Ask) => boolean,
): readonly FieldError[] =>
  asks.filter((ask) => !answer(ask)).map((ask) => errorAt(ask.place, REFUSED[ask.of]))
