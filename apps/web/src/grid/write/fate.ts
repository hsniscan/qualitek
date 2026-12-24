import { FIELD_CODES } from '@qualitek/engine/records'
import type { ApiError, ApiResult, ErrorCode } from '../../api/contract.ts'
import type { ReadRecord, WroteRecord } from '../../api/records-client.ts'
import type { Trouble } from './pending.ts'
import type { RefusalCode } from './refusal-text.ts'

// What an answer means for the write it answers (the table of decision 0024, section 4).

/** Nothing goes any more until something outside the table has changed. */
export const HALT_CODES = [
  'signed_out',
  'person_changed',
  'project_archived',
  'setup_pending',
  'type_not_ready',
] as const
export type HaltCode = (typeof HALT_CODES)[number]

export type Fate =
  | { readonly is: 'wrote'; readonly wrote: WroteRecord }
  /** The same request once more. `fault`: the server failed; after some of them it is listed. */
  | { readonly is: 'again'; readonly why: 'offline' | 'fault' }
  | { readonly is: 'busy'; readonly seconds: number | null }
  | { readonly is: 'halt'; readonly code: HaltCode }
  | { readonly is: 'clash'; readonly now: ReadRecord }
  /** Nothing more can be written into the record. */
  | { readonly is: 'gone'; readonly code: RefusalCode }
  | { readonly is: 'refused'; readonly trouble: Trouble }

type Plain = Exclude<Fate, { readonly is: 'wrote' | 'clash' | 'busy' | 'refused' }>
const PLAIN: Readonly<Partial<Record<ErrorCode, Plain>>> = {
  network_error: { is: 'again', why: 'offline' },
  internal_error: { is: 'again', why: 'fault' },
  // An answer that cannot be read says nothing of what was done.
  unknown_error: { is: 'again', why: 'fault' },
  not_authenticated: { is: 'halt', code: 'signed_out' },
  person_changed: { is: 'halt', code: 'person_changed' },
  project_archived: { is: 'halt', code: 'project_archived' },
  setup_pending: { is: 'halt', code: 'setup_pending' },
  type_not_ready: { is: 'halt', code: 'type_not_ready' },
  forbidden: { is: 'gone', code: 'forbidden' },
  not_found: { is: 'gone', code: 'record_gone' },
  record_deleted: { is: 'gone', code: 'record_gone' },
}

/** Refusals that say what is wrong with the fields. */
const OF_FIELDS: Readonly<Partial<Record<ErrorCode, RefusalCode>>> = {
  validation_failed: 'program_error',
  unknown_field: 'unknown_field',
  field_read_only: 'field_read_only',
  party_not_allowed: 'party_not_allowed',
}

const isFieldCode = (code: string): code is (typeof FIELD_CODES)[number] =>
  (FIELD_CODES as readonly string[]).includes(code)

function troubleOf({ code, recordRefusal: { fields = [], holder } = {} }: ApiError): Trouble {
  const said = fields.length === 0 ? {} : { fields }
  if (code === 'key_taken') return { code, ...said, ...(holder === undefined ? {} : { holder }) }
  if (code === 'too_many_dependents') return { code, ...said }
  const own = OF_FIELDS[code]
  // Whatever is not known here is not repeated for ever and not lost either.
  if (own === undefined) return { code: 'program_error', ...said }
  const first = fields[0]?.code
  return { code: first !== undefined && isFieldCode(first) ? first : own, ...said }
}

export function fateOf(result: ApiResult<WroteRecord>): Fate {
  if (result.ok) return { is: 'wrote', wrote: result.data }
  const { error } = result
  const { code, retryAfterSeconds, recordRefusal } = error
  // rate_limited: as when the server is busy, it says itself when to come back
  if (code === 'service_busy' || code === 'rate_limited')
    return { is: 'busy', seconds: retryAfterSeconds }
  if (code === 'version_conflict' && recordRefusal?.now !== undefined)
    return { is: 'clash', now: recordRefusal.now }
  return PLAIN[code] ?? { is: 'refused', trouble: troubleOf(error) }
}
