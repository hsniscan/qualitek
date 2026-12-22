// The people functions that run outside a project scope (decision 0013 §9): a company account's
// people, and an invitation seen from the invited person's side. Parameterised queries only; each
// call is one autocommit statement on the shared pool, never part of a wider transaction: the
// writing functions refuse to run outside READ COMMITTED (QK012), and the counter of unknown
// invitation keys must be committed whatever is answered next (as in auth-store.ts).
import type pg from 'pg'
import { z } from 'zod'
import { readOutcome, type FailureOf, type OutcomeResult, type SuccessOf } from './outcomes.ts'
import { DatabaseContractError, onlyRow, readRow, readRows, uuid } from './rows.ts'
import {
  eventRow,
  levelRow,
  personRow,
  previewRow,
  removedPersonRow,
  type AccountEvent,
  type AccountPerson,
  type InvitationDetails,
  type PeopleLevel,
  type RemovedPerson,
} from './views.ts'

/** The preview's answers besides `open` and `throttled`; `not_found` also for a malformed key. */
export const CLOSED_PREVIEW_STATES = [
  'expired',
  'revoked',
  'used',
  'unavailable',
  'project_archived',
  'not_found',
] as const
export type ClosedPreviewState = (typeof CLOSED_PREVIEW_STATES)[number]

export type PreviewResult =
  | { readonly state: 'open'; readonly invitation: InvitationDetails }
  | { readonly state: ClosedPreviewState }
  | { readonly state: 'throttled'; readonly retryAfterSeconds: number }

export type AcceptResult =
  | {
      readonly ok: true
      readonly outcome: SuccessOf<'app_invitation_accept'>
      readonly projectId: string
      /** For the log only. */
      readonly invitationId: string | null
    }
  | {
      readonly ok: false
      readonly outcome: FailureOf<'app_invitation_accept'>
      /** Only with already_member. */
      readonly projectId: string | null
      readonly invitationId: string | null
      /** Only with throttled. */
      readonly retryAfterSeconds: number | null
    }

export type RemovePersonResult =
  | { readonly ok: true; readonly removed: RemovedPerson }
  | { readonly ok: false; readonly outcome: FailureOf<'app_account_person_remove'> }

export interface AccountTarget {
  readonly tokenHash: Buffer
  readonly accountId: string
  /** Whom it is about; who does it is found from the session. */
  readonly userId: string
}

export interface AcceptArgs {
  readonly tokenHash: Buffer
  /** h1 (invite-key.ts), never the link's own key. */
  readonly inviteKey: Buffer
  readonly ipKey: Buffer
}

export interface PeopleStore {
  /** What the person may do with the people of a project; null for nothing. */
  readonly projectLevel: (tokenHash: Buffer, projectId: string) => Promise<PeopleLevel | null>
  /** Empty unless the session's user is an active owner. */
  readonly accountPeople: (
    tokenHash: Buffer,
    accountId: string,
  ) => Promise<readonly AccountPerson[]>
  /** Newest first. Empty unless the session's user is an active owner. */
  readonly accountEvents: (tokenHash: Buffer, accountId: string) => Promise<readonly AccountEvent[]>
  readonly addOwner: (args: AccountTarget) => Promise<OutcomeResult<'app_account_owner_add'>>
  readonly removeOwner: (args: AccountTarget) => Promise<OutcomeResult<'app_account_owner_remove'>>
  readonly removePerson: (args: AccountTarget) => Promise<RemovePersonResult>
  readonly previewInvitation: (inviteKey: Buffer, ipKey: Buffer) => Promise<PreviewResult>
  readonly acceptInvitation: (args: AcceptArgs) => Promise<AcceptResult>
}

/** The pool's query method: enough for autocommit calls, and easy to fake. */
export type Queryable = Pick<pg.Pool, 'query'>

const outcomeRow = z.object({ outcome: z.string() })
const waitRow = z.object({ retry_after_seconds: z.number() })
const acceptRow = z.object({ project_id: uuid.nullable(), invitation_id: uuid.nullable() })

/** As the database gives it; sendError makes it a whole number, at least 1. */
const waitOf = (fn: string, row: unknown): number => readRow(fn, waitRow, row).retry_after_seconds

function previewResult(row: unknown): PreviewResult {
  const fn = 'app_invitation_preview'
  const { outcome } = readRow(fn, outcomeRow, row)
  if (outcome === 'open') return { state: 'open', invitation: readRow(fn, previewRow, row) }
  if (outcome === 'throttled') return { state: 'throttled', retryAfterSeconds: waitOf(fn, row) }
  const state = CLOSED_PREVIEW_STATES.find((known) => known === outcome)
  if (state === undefined) throw new DatabaseContractError(fn, 'an unknown outcome')
  return { state }
}

function acceptResult(row: unknown): AcceptResult {
  const fn = 'app_invitation_accept'
  const result = readOutcome(fn, row)
  const { project_id: projectId, invitation_id: invitationId } = readRow(fn, acceptRow, row)
  if (result.ok) {
    if (projectId === null) throw new DatabaseContractError(fn, 'no project_id')
    return { ...result, projectId, invitationId }
  }
  return {
    ...result,
    projectId: result.outcome === 'already_member' ? projectId : null,
    invitationId,
    retryAfterSeconds: result.outcome === 'throttled' ? waitOf(fn, row) : null,
  }
}

export function createPgPeopleStore(db: Queryable): PeopleStore {
  /** `fn` in schema public, called with positional parameters. */
  const call = async (
    fn: string,
    columns: string,
    values: readonly unknown[],
  ): Promise<readonly unknown[]> => {
    const parameters = values.map((_value, i) => `$${String(i + 1)}`).join(', ')
    const { rows } = await db.query<Record<string, unknown>>(
      `select ${columns} from public.${fn}(${parameters})`,
      [...values],
    )
    return rows
  }
  const target = ({ tokenHash, accountId, userId }: AccountTarget): readonly unknown[] => [
    tokenHash,
    accountId,
    userId,
  ]
  return {
    projectLevel: async (tokenHash, projectId) => {
      // Named here, so a function that returns the level itself and one that returns a row of one
      // column are read alike.
      const { rows } = await db.query<Record<string, unknown>>(
        'select l.level from public.app_project_people_level($1, $2) as l(level)',
        [tokenHash, projectId],
      )
      return levelOf(rows)
    },

    accountPeople: async (tokenHash, accountId) => {
      const fn = 'app_account_people'
      const columns =
        'user_id, display_name, email, is_owner, active, person_removed, open_invitations, projects'
      return readRows(fn, personRow, await call(fn, columns, [tokenHash, accountId]))
    },

    accountEvents: async (tokenHash, accountId) => {
      const fn = 'app_account_events'
      const columns = 'event_id, action, created_at, user_name, actor_name'
      return readRows(fn, eventRow, await call(fn, columns, [tokenHash, accountId]))
    },

    addOwner: async (args) => {
      const fn = 'app_account_owner_add'
      return readOutcome(fn, onlyRow(fn, await call(fn, 'outcome', target(args))))
    },

    removeOwner: async (args) => {
      const fn = 'app_account_owner_remove'
      return readOutcome(fn, onlyRow(fn, await call(fn, 'outcome', target(args))))
    },

    removePerson: async (args) => {
      const fn = 'app_account_person_remove'
      const row = onlyRow(fn, await call(fn, 'outcome, projects, invitations', target(args)))
      const result = readOutcome(fn, row)
      return result.ok ? { ok: true, removed: readRow(fn, removedPersonRow, row) } : result
    },

    previewInvitation: async (inviteKey, ipKey) => {
      const fn = 'app_invitation_preview'
      const columns =
        'outcome, account_name, project_name, role_labels, party_name, masked_email, expires_at, ' +
        'timezone, retry_after_seconds'
      return previewResult(onlyRow(fn, await call(fn, columns, [inviteKey, ipKey])))
    },

    acceptInvitation: async ({ tokenHash, inviteKey, ipKey }) => {
      const fn = 'app_invitation_accept'
      const columns = 'outcome, project_id, invitation_id, retry_after_seconds'
      return acceptResult(onlyRow(fn, await call(fn, columns, [tokenHash, inviteKey, ipKey])))
    },
  }
}

/** The level in the rows of app_project_people_level; no row is no level. */
export function levelOf(rows: readonly unknown[]): PeopleLevel | null {
  const fn = 'app_project_people_level'
  return rows.length === 0 ? null : readRow(fn, levelRow, onlyRow(fn, rows)).level
}
