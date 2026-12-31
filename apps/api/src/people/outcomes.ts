// What each writing function of decision 0013 may answer (§9) and the HTTP answer of every failure
// (§12). FAILURE_ANSWERS must have a line for each failure listed here and no other: a missing or a
// spare one does not compile. A word not listed for its function is a broken contract (500).
import { z } from 'zod'
import type { ProjectErrorReply } from '../projects/project-reply.ts'
import type { Field } from '../projects/validation.ts'
import { DatabaseContractError, readRow } from './rows.ts'

const COMMON = ['not_authenticated', 'not_found', 'forbidden'] as const
/** app_role_check: whether the roles and the party go together, and may be given at all. */
const ROLE_CHECK = [
  'role_unknown',
  'role_not_allowed',
  'party_required',
  'party_unknown',
  'party_mismatch',
] as const

/** A closed party of the same name is opened again, as the same row (decision 0034 §4). */
const PARTY_OPENED = ['created', 'replayed', 'reopened'] as const
const PARTY_NOT_OPENED = [
  ...COMMON,
  'conflict',
  'name_taken',
  // a closed one that a record from the bin names keeps its kind
  'party_in_use',
  'limit_reached',
  'setup_pending',
  'project_archived',
] as const

export const OUTCOMES = {
  app_party_add: {
    success: PARTY_OPENED,
    failure: PARTY_NOT_OPENED,
  },
  // of an upload (0046_party_close.sql)
  app_import_party_open: {
    success: PARTY_OPENED,
    failure: [...PARTY_NOT_OPENED, 'not_resumable'],
  },
  app_party_update: {
    success: ['updated'],
    failure: [...COMMON, 'name_taken', 'party_in_use', 'project_archived'],
  },
  app_invitation_create: {
    success: ['created', 'replayed'],
    failure: [
      ...COMMON,
      'conflict',
      'already_member',
      'person_removed',
      'demo_project',
      'limit_reached',
      'setup_pending',
      'project_archived',
      ...ROLE_CHECK,
    ],
  },
  // role_not_allowed: a manager and an invitation that carries a restricted role (§3).
  app_invitation_revoke: {
    success: ['revoked'],
    failure: [...COMMON, 'closed', 'role_not_allowed'],
  },
  app_invitation_accept: {
    success: ['accepted', 'replayed'],
    failure: [
      'not_authenticated',
      'not_found',
      'already_member',
      'email_mismatch',
      'outdated',
      'project_archived',
      'expired',
      'revoked',
      'used',
      'unavailable',
      'throttled',
    ],
  },
  app_project_member_set: {
    success: ['updated'],
    failure: [
      ...COMMON,
      'project_archived',
      'setup_pending',
      'person_removed',
      'state_changed',
      ...ROLE_CHECK,
    ],
  },
  app_project_join: {
    success: ['joined'],
    failure: [...COMMON, 'already_member', 'project_archived', 'setup_pending', ...ROLE_CHECK],
  },
  // role_not_allowed: a manager and a person with an open invitation to a restricted role (§3).
  app_project_member_deactivate: {
    success: ['deactivated'],
    failure: [...COMMON, 'role_not_allowed'],
  },
  app_account_owner_add: {
    success: ['added'],
    failure: [...COMMON, 'account_inactive', 'person_not_found'],
  },
  // account_inactive: only in a closed account, for both.
  app_account_owner_remove: {
    success: ['removed'],
    failure: [...COMMON, 'account_inactive', 'last_owner', 'person_not_found'],
  },
  app_account_person_remove: {
    success: ['removed'],
    failure: [...COMMON, 'account_inactive', 'last_owner', 'person_not_found'],
  },
} as const

export type PeopleFunction = keyof typeof OUTCOMES
export type SuccessOf<F extends PeopleFunction> = (typeof OUTCOMES)[F]['success'][number]
export type FailureOf<F extends PeopleFunction> = (typeof OUTCOMES)[F]['failure'][number]
export type Failure = FailureOf<PeopleFunction>

interface Answer {
  readonly status: 400 | 401 | 403 | 404 | 409 | 429
  readonly code: string
  /** Only with validation_failed. */
  readonly field?: { readonly field: Field; readonly rule: string }
}

const conflict = (code: string): Answer => ({ status: 409, code })
const refusedField = (field: Field, rule: string): Answer => ({
  status: 400,
  code: 'validation_failed',
  field: { field, rule },
})

export const FAILURE_ANSWERS: Readonly<Record<Failure, Answer>> = {
  role_unknown: refusedField('roleKeys', 'role_unknown'),
  party_required: refusedField('partyId', 'party_required'),
  party_unknown: refusedField('partyId', 'party_unknown'),
  party_mismatch: refusedField('partyId', 'party_mismatch'),
  not_authenticated: { status: 401, code: 'not_authenticated' },
  forbidden: { status: 403, code: 'forbidden' },
  // Nobody is invited into a demo project (decision 0026 §5).
  demo_project: { status: 409, code: 'demo_project' },
  role_not_allowed: { status: 403, code: 'role_not_allowed' },
  person_removed: { status: 403, code: 'person_removed' },
  email_mismatch: { status: 403, code: 'invitation_email_mismatch' },
  not_found: { status: 404, code: 'not_found' },
  person_not_found: { status: 404, code: 'person_not_found' },
  name_taken: conflict('party_name_taken'),
  conflict: conflict('conflict'),
  already_member: conflict('already_member'),
  limit_reached: conflict('limit_reached'),
  setup_pending: conflict('setup_pending'),
  project_archived: conflict('project_archived'),
  party_in_use: conflict('party_in_use'),
  not_resumable: conflict('not_resumable'),
  account_inactive: conflict('account_inactive'),
  last_owner: conflict('last_owner'),
  state_changed: conflict('state_changed'),
  closed: conflict('invitation_closed'),
  used: conflict('invitation_used'),
  revoked: conflict('invitation_revoked'),
  expired: conflict('invitation_expired'),
  outdated: conflict('invitation_outdated'),
  unavailable: conflict('invitation_unavailable'),
  throttled: { status: 429, code: 'too_many_attempts' },
}

export interface FailureExtra {
  /** With throttled: sent as Retry-After and in details (sendError rounds it). */
  readonly retryAfterSeconds?: number
  /** With already_member while accepting: the project the person is in. */
  readonly projectId?: string
}

export function failureReply(outcome: Failure, extra: FailureExtra = {}): ProjectErrorReply {
  const { status, code, field } = FAILURE_ANSWERS[outcome]
  const details = {
    ...(field === undefined ? {} : { fields: [field] }),
    ...(extra.projectId === undefined ? {} : { projectId: extra.projectId }),
  }
  return {
    ok: false,
    status,
    code,
    ...(Object.keys(details).length === 0 ? {} : { details }),
    ...(extra.retryAfterSeconds === undefined
      ? {}
      : { retryAfterSeconds: extra.retryAfterSeconds }),
  }
}

export type OutcomeResult<F extends PeopleFunction> =
  | { readonly ok: true; readonly outcome: SuccessOf<F> }
  | { readonly ok: false; readonly outcome: FailureOf<F> }

const outcomeRow = z.object({ outcome: z.string() })

/** The outcome column of a function's row; a word not listed for that function throws. */
export function readOutcome<F extends PeopleFunction>(fn: F, row: unknown): OutcomeResult<F> {
  const { outcome } = readRow(fn, outcomeRow, row)
  const words: { success: readonly string[]; failure: readonly string[] } = OUTCOMES[fn]
  if (words.success.includes(outcome)) return { ok: true, outcome: outcome as SuccessOf<F> }
  if (words.failure.includes(outcome)) return { ok: false, outcome: outcome as FailureOf<F> }
  throw new DatabaseContractError(fn, 'an unknown outcome')
}
