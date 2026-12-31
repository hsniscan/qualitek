// The people functions called inside the project scope (decision 0013 §9). The writing ones only
// say how it went; what the page shows afterwards is read again, in the same transaction, from the
// same functions that fill the people page, so an answer never differs from the list.
import { sql, type RawBuilder, type ScopedDb } from '@qualitek/db/query'
import { z } from 'zod'
import type { InvitationInput, MemberChange, PartyChange, PartyInput, RoleChoice } from './input.ts'
import {
  readOutcome,
  type FailureOf,
  type OutcomeResult,
  type PeopleFunction,
  type SuccessOf,
} from './outcomes.ts'
import { levelOf } from './people-store.ts'
import { onlyRow, readRow, readRows, uuid } from './rows.ts'
import {
  invitationRow,
  memberRow,
  partyRow,
  roleRow,
  type Invitation,
  type Member,
  type Party,
  type PeopleLevel,
  type ProjectRole,
} from './views.ts'

/** Whose session, and in which project: the first two arguments of every function here. */
export interface Caller {
  readonly tokenHash: Buffer
  readonly projectId: string
}

const run = async (tx: ScopedDb, query: RawBuilder<unknown>): Promise<readonly unknown[]> =>
  (await query.execute(tx)).rows

const args = ({ tokenHash, projectId }: Caller): RawBuilder<unknown> =>
  sql`${tokenHash}, ${projectId}::uuid`

const roleArray = (roleKeys: readonly string[]): RawBuilder<unknown> =>
  sql`${[...roleKeys]}::text[]`

export const readLevel = async (tx: ScopedDb, caller: Caller): Promise<PeopleLevel | null> =>
  levelOf(
    await run(
      tx,
      sql`select l.level from public.app_project_people_level(${args(caller)}) as l(level)`,
    ),
  )

const memberRows = (caller: Caller): RawBuilder<unknown> => sql`
  select member_id, user_id, display_name, email, role_keys, party_id, active, is_account_owner,
         person_removed, activated_at, can_change
    from public.app_project_members(${args(caller)})`

const invitationRows = (caller: Caller): RawBuilder<unknown> => sql`
  select invitation_id, email, role_keys, party_id, state, created_at, expires_at, can_change
    from public.app_project_invitations(${args(caller)})`

export const readMembers = async (tx: ScopedDb, caller: Caller): Promise<readonly Member[]> =>
  readRows('app_project_members', memberRow, await run(tx, memberRows(caller)))

export const readInvitations = async (
  tx: ScopedDb,
  caller: Caller,
): Promise<readonly Invitation[]> =>
  readRows('app_project_invitations', invitationRow, await run(tx, invitationRows(caller)))

export const readRoles = async (tx: ScopedDb, caller: Caller): Promise<readonly ProjectRole[]> =>
  readRows(
    'app_project_roles',
    roleRow,
    await run(
      tx,
      sql`select role_key, label, party_kind, needs_party, sees_all, restricted, assignable, admin
            from public.app_project_roles(${args(caller)})`,
    ),
  )

/**
 * The project's parties, from the table itself (§4): the application role may read it. Without the closed ones
 * (decision 0034 §4), which no member and no invitation names.
 */
export const readParties = async (tx: ScopedDb, projectId: string): Promise<readonly Party[]> =>
  readRows(
    'party',
    partyRow,
    await run(
      tx,
      sql`select id, name, kind from party
           where project_id = ${projectId}::uuid and closed_at is null order by name, id`,
    ),
  )

/** By its id; one that was opened again keeps its own and is found by its name. */
export const readParty = async (
  tx: ScopedDb,
  projectId: string,
  by: { readonly id: string } | { readonly name: string },
): Promise<Party> =>
  readRow(
    'party',
    partyRow,
    onlyRow(
      'party',
      await run(
        tx,
        sql`select id, name, kind from party
             where project_id = ${projectId}::uuid and ${
               'id' in by ? sql`id = ${by.id}::uuid` : sql`name = btrim(${by.name}, ' ')`
             }`,
      ),
    ),
  )

export const readInvitation = async (
  tx: ScopedDb,
  caller: Caller,
  invitationId: string,
): Promise<Invitation> => {
  const query = sql`${invitationRows(caller)} where invitation_id = ${invitationId}::uuid`
  const fn = 'app_project_invitations'
  return readRow(fn, invitationRow, onlyRow(fn, await run(tx, query)))
}

/** One member, by the membership's id or by whose it is. */
export const readMember = async (
  tx: ScopedDb,
  caller: Caller,
  by: { readonly memberId: string } | { readonly userId: string },
): Promise<Member> => {
  const mine =
    'memberId' in by ? sql`member_id = ${by.memberId}::uuid` : sql`user_id = ${by.userId}::uuid`
  const fn = 'app_project_members'
  const query = sql`${memberRows(caller)} where ${mine}`
  return readRow(fn, memberRow, onlyRow(fn, await run(tx, query)))
}

/** Calls a function that answers one row with only an outcome. */
const outcomeOf = async <F extends PeopleFunction>(
  tx: ScopedDb,
  fn: F,
  parameters: RawBuilder<unknown>,
): Promise<OutcomeResult<F>> => {
  const query = sql`select outcome from public.${sql.raw(fn)}(${parameters})`
  return readOutcome(fn, onlyRow(fn, await run(tx, query)))
}

export const addParty = (
  tx: ScopedDb,
  caller: Caller,
  party: PartyInput,
): Promise<OutcomeResult<'app_party_add'>> =>
  outcomeOf(
    tx,
    'app_party_add',
    sql`${args(caller)}, ${party.id}::uuid, ${party.name}, ${party.kind}`,
  )

const openedRow = z.object({ party_id: uuid })

/** For an upload that is being written; `partyId` is that of the closed one when there was one of the name. */
export async function openImportParty(
  tx: ScopedDb,
  caller: Caller,
  runId: string,
  { id, name, kind }: PartyInput,
): Promise<
  | {
      readonly ok: true
      readonly outcome: SuccessOf<'app_import_party_open'>
      readonly partyId: string
    }
  | { readonly ok: false; readonly outcome: FailureOf<'app_import_party_open'> }
> {
  const fn = 'app_import_party_open'
  const query = sql`
    select outcome, party_id from public.app_import_party_open(
      ${args(caller)}, ${runId}::uuid, ${id}::uuid, ${name}, ${kind})`
  const row = onlyRow(fn, await run(tx, query))
  const result = readOutcome(fn, row)
  return result.ok ? { ...result, partyId: readRow(fn, openedRow, row).party_id } : result
}

export const updateParty = (
  tx: ScopedDb,
  caller: Caller,
  party: PartyChange,
): Promise<OutcomeResult<'app_party_update'>> =>
  outcomeOf(
    tx,
    'app_party_update',
    sql`${args(caller)}, ${party.partyId}::uuid, ${party.name}, ${party.kind}`,
  )

export type CreateInvitationResult =
  | {
      readonly ok: true
      readonly outcome: SuccessOf<'app_invitation_create'>
      /** Whether an earlier invitation to the same address was withdrawn. */
      readonly replaced: boolean
    }
  | { readonly ok: false; readonly outcome: FailureOf<'app_invitation_create'> }

const replacedRow = z.object({ replaced: z.boolean() })

/** `inviteTokenHash` is sha256(h1) (invite-key.ts); neither h1 nor the key comes here. */
export async function createInvitation(
  tx: ScopedDb,
  caller: Caller,
  invitation: InvitationInput,
  inviteTokenHash: Buffer,
): Promise<CreateInvitationResult> {
  const fn = 'app_invitation_create'
  const { id, email, roleKeys, partyId } = invitation
  const query = sql`
    select outcome, replaced from public.app_invitation_create(
      ${args(caller)}, ${id}::uuid, ${email}, ${roleArray(roleKeys)}, ${partyId}::uuid,
      ${inviteTokenHash})`
  const row = onlyRow(fn, await run(tx, query))
  const result = readOutcome(fn, row)
  if (!result.ok) return result
  // A repeated request replaced nothing now, whatever the first one did.
  const replaced = result.outcome === 'created' && readRow(fn, replacedRow, row).replaced
  return { ...result, replaced }
}

export const revokeInvitation = (
  tx: ScopedDb,
  caller: Caller,
  invitationId: string,
): Promise<OutcomeResult<'app_invitation_revoke'>> =>
  outcomeOf(tx, 'app_invitation_revoke', sql`${args(caller)}, ${invitationId}::uuid`)

export const setMember = (
  tx: ScopedDb,
  caller: Caller,
  { memberId, roleKeys, partyId, expectActive }: MemberChange,
): Promise<OutcomeResult<'app_project_member_set'>> =>
  outcomeOf(
    tx,
    'app_project_member_set',
    sql`${args(caller)}, ${memberId}::uuid, ${roleArray(roleKeys)}, ${partyId}::uuid,
        ${expectActive}`,
  )

export const joinProject = (
  tx: ScopedDb,
  caller: Caller,
  { roleKeys, partyId }: RoleChoice,
): Promise<OutcomeResult<'app_project_join'>> =>
  outcomeOf(tx, 'app_project_join', sql`${args(caller)}, ${roleArray(roleKeys)}, ${partyId}::uuid`)

export const deactivateMember = (
  tx: ScopedDb,
  caller: Caller,
  memberId: string,
): Promise<OutcomeResult<'app_project_member_deactivate'>> =>
  outcomeOf(tx, 'app_project_member_deactivate', sql`${args(caller)}, ${memberId}::uuid`)
