/** What of an operation is not undone, and why (decision 0019 §6): it was changed since, or does not fit any more. */
import type { RowRefused } from '../write/refused.ts'

export type SkipCode =
  /** Somebody changed it since; what they wrote stays. */
  | 'changed'
  /** Of a record that would go: another one points to it. */
  | 'linked'
  /** The record is in the bin; told to whoever sees it there, for anybody else it is not_found. */
  | 'record_deleted'
  | 'not_found'
  /** Its number belongs to somebody else by now. */
  | 'key_taken'
  /** What a link would point to again is deleted. */
  | 'target_deleted'
  | 'too_many'
  | 'duplicate'
  /** The definition has no such field any more; which one is not said. */
  | 'field_gone'
  /** The old value does not fit the definition of today. */
  | 'invalid'
  | 'too_many_dependents'
  | 'type_not_ready'

export interface SkipPlace {
  /** As in a role's field list. */
  readonly path: string
  /** The item of a group, the row of a table (its item, or the id of a free row), or a link. */
  readonly item?: string
}

/** One thing that is left as it is. */
export interface Skip {
  readonly code: SkipCode
  /** Null: no field is named; of work that was given, and of a field the definition has no more, none can be. */
  readonly place: SkipPlace | null
  /** Nothing of the record is undone; a place says then what the reason is, not what stays. */
  readonly whole?: true
}

export const skip = (code: SkipCode, path: string, item?: string | null): Skip => ({
  code,
  place: { path, ...(item === undefined || item === null ? {} : { item }) },
})

export const wholeRecord = (code: SkipCode): readonly Skip[] => [{ code, place: null, whole: true }]

const CODES: Partial<Record<RowRefused['code'], SkipCode>> = {
  record_linked: 'linked',
  key_taken: 'key_taken',
  target_deleted: 'target_deleted',
}

/** What the rules between records say of one of them (rules.ts, rekey.ts): it stays as it is, with all its fields. */
export const skipsOf = ({ code, fields }: RowRefused): readonly Skip[] => {
  // links that do not say the same any more, a key that is empty or too long: a value that does not fit
  const why = CODES[code] ?? 'invalid'
  const places = fields.filter(({ path }) => path !== '')
  return places.length === 0
    ? wholeRecord(why)
    : places.map(({ path }) => ({ ...skip(why, path), whole: true }))
}
