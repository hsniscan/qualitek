// What the engine says of a write, as the HTTP answer (decision 0019 §1, "Hata kodları"): one table for
// every route that writes records. A code that is missing here does not compile.
import type {
  AppliedFills,
  Accepted,
  BoundTexts,
  LinkedBy,
  ReadRecord,
  RowCode,
  RowRefused,
  Undid,
  Wrote,
} from '@qualitek/engine'
import type { ProjectErrorReply } from '../projects/project-reply.ts'

const STATUS: Readonly<Record<RowCode, 400 | 403 | 404 | 409>> = {
  validation_failed: 400,
  unknown_field: 400,
  forbidden: 403,
  field_read_only: 403,
  party_not_allowed: 403,
  not_found: 404,
  key_taken: 409,
  type_not_ready: 409,
  version_conflict: 409,
  doubt_gone: 409,
  record_deleted: 409,
  not_deleted: 409,
  record_linked: 409,
  target_deleted: 409,
  too_many_dependents: 409,
}

/** The record that has the key already, for whoever sees it. */
export interface KeyHolder {
  readonly id: string
  readonly key: string | null
}
export type HolderOf = (refused: RowRefused) => KeyHolder | null

const details = (
  refused: RowRefused,
  holder: KeyHolder | null,
): Readonly<Record<string, unknown>> => ({
  ...(refused.fields.length === 0 ? {} : { fields: refused.fields }),
  ...(holder === null ? {} : { record: holder }),
})

/**
 * Of a request about one record. `more`: the record as somebody else has left it (version_conflict), or
 * who points to it (record_linked); a request about many says the code alone.
 */
export function rowError(
  refused: RowRefused,
  holderOf: HolderOf,
  about: { readonly record: ReadRecord } | LinkedBy | null = null,
): ProjectErrorReply {
  const more = { ...details(refused, holderOf(refused)), ...about }
  return {
    ...{ ok: false, status: STATUS[refused.code], code: refused.code },
    ...(Object.keys(more).length === 0 ? {} : { details: more }),
  }
}

/** Of a request about many: the others were written. */
export const skippedRow = (refused: RowRefused, holderOf: HolderOf): object => ({
  ...{ id: refused.id, code: refused.code, fields: refused.fields },
  ...details(refused, holderOf(refused)),
})

type Whole = Exclude<Wrote['outcome'], 'written' | 'replayed'>
const WHOLE: Readonly<Record<Whole, ProjectErrorReply>> = {
  person_changed: { ok: false, status: 409, code: 'person_changed' },
  time_zone_unknown: { ok: false, status: 409, code: 'time_zone_unknown' },
  too_large: { ok: false, status: 413, code: 'payload_too_large' },
}
export const wholeError = (outcome: Whole): ProjectErrorReply => WHOLE[outcome]

export const ID_TAKEN: ProjectErrorReply = { ok: false, status: 409, code: 'id_taken' }
/** The id of the request belongs to one that did something else: nothing was done with this record. */
export const REQUEST_TAKEN: ProjectErrorReply = { ok: false, status: 409, code: 'request_taken' }

type NotUndone = Exclude<Undid['outcome'], 'reverted' | 'replayed'>
/** Undoing an operation: what is said of the request as a whole. Nothing was written. */
const NOT_UNDONE: Readonly<Record<NotUndone, ProjectErrorReply['status']>> = {
  person_changed: 409,
  time_zone_unknown: 409,
  request_taken: 409,
  not_found: 404,
  // neither which record it was nor how many
  forbidden: 403,
  record_linked: 409,
  not_revertible: 409,
  already_reverted: 409,
}
export const notUndone = (outcome: NotUndone): ProjectErrorReply => ({
  ...{ ok: false, status: NOT_UNDONE[outcome], code: outcome },
})

type NotApplied = Exclude<AppliedFills['outcome'], 'applied' | 'replayed'>
/** Putting the rules to the records that stand: nothing was written. */
const NOT_APPLIED: Readonly<Record<NotApplied, ProjectErrorReply['status']>> = {
  person_changed: 409,
  request_taken: 409,
  // whether there is something to put to them or not
  forbidden: 403,
  rules_changed: 409,
  too_many_records: 409,
}
export const notApplied = (outcome: NotApplied): ProjectErrorReply => ({
  ...{ ok: false, status: NOT_APPLIED[outcome], code: outcome },
})

type NotAccepted = Exclude<Accepted['outcome'], 'accepted'>
/** A yes to what waits: nothing of this part was written. */
const NOT_ACCEPTED: Readonly<Record<NotAccepted, ProjectErrorReply['status']>> = {
  person_changed: 409,
  time_zone_unknown: 409,
  request_taken: 409,
  not_resumable: 409,
  party_changed: 409,
  definition_changed: 409,
  part_too_large: 409,
  too_many_records: 409,
}
export const notAccepted = (outcome: NotAccepted): ProjectErrorReply => ({
  ...{ ok: false, status: NOT_ACCEPTED[outcome], code: outcome },
})

type NotBound = Exclude<BoundTexts['outcome'], 'bound' | 'field_refused'>
/** Linking a text on many records: nothing of this part was written. */
const NOT_BOUND: Readonly<Record<NotBound, ProjectErrorReply['status']>> = {
  person_changed: 409,
  time_zone_unknown: 409,
  request_taken: 409,
  target_changed: 409,
  not_resumable: 409,
  party_changed: 409,
  definition_changed: 409,
  too_many_records: 409,
}
export const notBound = (outcome: NotBound): ProjectErrorReply => ({
  ...{ ok: false, status: NOT_BOUND[outcome], code: outcome },
})
