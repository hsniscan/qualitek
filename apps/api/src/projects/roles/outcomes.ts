// Every way a role change can fail and its HTTP answer, in one table (decision 0014 §15, the pattern
// of people/outcomes.ts): what the database functions of 0020 may answer, what the engine refuses and
// what the handler finds itself. FAILURE_ANSWERS must have a line for each and no other: a missing or
// a spare one does not compile. A word not listed for its function is a broken contract (500).
import type { RoleRefusalCode } from '@qualitek/engine'
import { z } from 'zod'
import { DatabaseContractError, readRow } from '../../people/rows.ts'

const COMMON = ['not_authenticated', 'not_found', 'forbidden'] as const

/** What stands in the way of taking a role away: the column `problem` of app_role_removal. */
export const REMOVAL_PROBLEMS = [
  'not_authenticated',
  'forbidden',
  'no_admin_role',
  'role_in_use',
  'person_removed',
  'role_not_allowed',
  'role_unknown',
  'party_required',
  'party_mismatch',
  'party_unknown',
  'no_definition_editor',
] as const
export type RemovalProblem = (typeof REMOVAL_PROBLEMS)[number]

export const OUTCOMES = {
  app_definition_lock: { success: ['locked'], failure: COMMON },
  // role_unknown: the role is not in the definition in force any more.
  app_role_removal: { success: ['ok'], failure: [...COMMON, 'role_unknown'] },
  app_definition_activate: {
    success: ['activated'],
    failure: [
      'not_found',
      ...REMOVAL_PROBLEMS,
      // Faults of this server or of the database, never of the person who asks.
      'invalid_patch',
      'plan_mismatch',
      'roles_orphaned',
    ],
  },
} as const

export type RoleFunction = keyof typeof OUTCOMES
export type FailureOf<F extends RoleFunction> = (typeof OUTCOMES)[F]['failure'][number]

/** What only the handler knows. */
type OwnFailure =
  /** The id is used by another request. */
  | 'conflict'
  | 'project_archived'
  /** The definition is not the one the person worked on any more. */
  | 'definition_changed'
  /** The definition in force does not pass today's rules, so no change of it does (outdated.ts). */
  | 'definition_outdated'
  /** Who has the role is not what the person was shown and agreed to. */
  | 'state_changed'
  /** Only the last change of the roles can be taken back. */
  | 'not_latest'
  | 'role_change_limit_reached'

export type RoleFailure = FailureOf<RoleFunction> | RoleRefusalCode | OwnFailure

interface Answer {
  readonly status: 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500
  readonly code: string
}

const answer = (status: Answer['status'], code: string): Answer => ({ status, code })
/** Told apart in the log alone. */
const BROKEN = answer(500, 'internal_error')

export const FAILURE_ANSWERS: Readonly<Record<RoleFailure, Answer>> = {
  invalid_change: answer(400, 'invalid_change'),
  role_unknown: answer(400, 'role_unknown'),
  party_required: answer(400, 'party_required'),
  party_mismatch: answer(400, 'party_mismatch'),
  not_authenticated: answer(401, 'not_authenticated'),
  forbidden: answer(403, 'forbidden'),
  role_escalation: answer(403, 'role_escalation'),
  role_not_allowed: answer(403, 'role_not_allowed'),
  person_removed: answer(403, 'person_removed'),
  not_found: answer(404, 'not_found'),
  conflict: answer(409, 'conflict'),
  project_archived: answer(409, 'project_archived'),
  definition_changed: answer(409, 'definition_changed'),
  definition_outdated: answer(409, 'definition_outdated'),
  state_changed: answer(409, 'state_changed'),
  not_latest: answer(409, 'not_latest'),
  role_in_use: answer(409, 'role_in_use'),
  role_has_duty: answer(409, 'role_has_duty'),
  role_name_taken: answer(409, 'role_name_taken'),
  role_limit_reached: answer(409, 'role_limit_reached'),
  no_admin_role: answer(409, 'no_admin_role'),
  no_definition_editor: answer(409, 'no_definition_editor'),
  role_rejected: answer(422, 'role_rejected'),
  role_change_limit_reached: answer(429, 'role_change_limit_reached'),
  // The party of a member is a row of the project: the database keeps it (a foreign key).
  party_unknown: BROKEN,
  invalid_patch: BROKEN,
  plan_mismatch: BROKEN,
  roles_orphaned: BROKEN,
}

export type OutcomeResult<F extends RoleFunction> =
  { readonly ok: true } | { readonly ok: false; readonly outcome: FailureOf<F> }

const outcomeRow = z.object({ outcome: z.string() })

/** The outcome column of a function's row; a word not listed for that function throws. */
export function readOutcome<F extends RoleFunction>(fn: F, row: unknown): OutcomeResult<F> {
  const { outcome } = readRow(fn, outcomeRow, row)
  const words: { success: readonly string[]; failure: readonly string[] } = OUTCOMES[fn]
  if (words.success.includes(outcome)) return { ok: true }
  if (words.failure.includes(outcome)) return { ok: false, outcome: outcome as FailureOf<F> }
  throw new DatabaseContractError(fn, 'an unknown outcome')
}
