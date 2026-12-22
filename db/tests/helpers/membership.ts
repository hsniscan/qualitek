// Helpers for the account membership tests (decision 0013, İş 3d-1). Every value is made up
// (rule 9). The functions are called as the application role; what 3d-1 has no function for (an
// ended membership, a member with another role) is written by the owner.
import type pg from 'pg'
import { addAccountMember, newAccount, newProject, newUserWithSession } from './accounts.ts'
import type { User } from './accounts.ts'

/** The three functions of 0011 the application role may run, with their identity arguments. */
export const MEMBERSHIP_FUNCTIONS: Readonly<Record<string, string>> = {
  app_account_owner_add: 'p_token_hash bytea, p_account_id uuid, p_user_id uuid',
  app_account_owner_remove: 'p_token_hash bytea, p_account_id uuid, p_user_id uuid',
  app_account_events: 'p_token_hash bytea, p_account_id uuid',
}

/** Private routines of 0011: neither the application nor PUBLIC may run them. */
export const MEMBERSHIP_HELPERS: Readonly<Record<string, string>> = {
  app_is_account_owner: 'p_user uuid, p_account uuid',
  app_account_owner_lock: 'p_token_hash bytea, p_account_id uuid',
  account_member_event_append_only: '',
  account_member_last_owner: '',
}

export interface Firm {
  readonly boss: User
  readonly accountId: string
  readonly projectId: string
}

/** A new account with its one owner and one project, all opened through the functions. */
export async function newFirm(app: pg.ClientBase): Promise<Firm> {
  const boss = await newUserWithSession(app)
  const accountId = await newAccount(app, boss)
  return { boss, accountId, projectId: await newProject(app, boss, accountId) }
}

export interface OwnerResult {
  readonly outcome: string
}

export type OwnerCall = (
  client: pg.ClientBase,
  token: Buffer | null,
  accountId: string | null,
  userId: string | null,
) => Promise<OwnerResult>

/** One row with nothing but the outcome; anything else fails the test. */
async function ownerCall(
  client: pg.ClientBase,
  sql: string,
  values: readonly unknown[],
): Promise<OwnerResult> {
  const r = await client.query<OwnerResult>(sql, [...values])
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined || Object.keys(row).length !== 1) {
    throw new Error(`not one row with an outcome: ${sql}`)
  }
  return row
}

export const ownerAdd: OwnerCall = (client, token, accountId, userId) =>
  ownerCall(client, 'select * from app_account_owner_add($1, $2, $3)', [token, accountId, userId])

export const ownerRemove: OwnerCall = (client, token, accountId, userId) =>
  ownerCall(client, 'select * from app_account_owner_remove($1, $2, $3)', [
    token,
    accountId,
    userId,
  ])

export interface AccountEvent {
  readonly event_id: string
  readonly action: string
  readonly created_at: Date
  readonly user_id: string
  readonly user_name: string
  readonly actor_id: string
  readonly actor_name: string
}

export async function accountEvents(
  client: pg.ClientBase,
  token: Buffer | null,
  accountId: string | null,
): Promise<readonly AccountEvent[]> {
  return (
    await client.query<AccountEvent>('select * from app_account_events($1, $2)', [token, accountId])
  ).rows
}

export interface AccountMemberRow {
  readonly user_id: string
  readonly account_role: string
  readonly active: boolean
  readonly ended: boolean
  readonly ended_by: string | null
  readonly created_by: string
}

/** Every membership row of the account, read by the owner, in user id order. */
export async function accountMembers(
  owner: pg.ClientBase,
  accountId: string,
): Promise<readonly AccountMemberRow[]> {
  return (
    await owner.query<AccountMemberRow>(
      `select user_id, account_role, active, ended_at is not null as ended, ended_by, created_by
         from account_member where account_id = $1 order by user_id`,
      [accountId],
    )
  ).rows
}

/** The ids of the account's active owners, sorted. */
export async function activeOwners(
  owner: pg.ClientBase,
  accountId: string,
): Promise<readonly string[]> {
  return (await accountMembers(owner, accountId))
    .filter((m) => m.account_role === 'owner' && m.active)
    .map((m) => m.user_id)
}

export interface StoredEvent {
  readonly user_id: string
  readonly action: string
  readonly created_by: string
}

/** The stored events of the account in the order they were written (seq). */
export async function storedEvents(
  owner: pg.ClientBase,
  accountId: string,
): Promise<readonly StoredEvent[]> {
  return (
    await owner.query<StoredEvent>(
      `select user_id, action, created_by from account_member_event
        where account_id = $1 order by seq`,
      [accountId],
    )
  ).rows
}

/** Ends an account membership as the owner, past the functions; the triggers still apply. */
export async function endAccountMember(
  owner: pg.ClientBase,
  accountId: string,
  userId: string,
): Promise<void> {
  const r = await owner.query(
    `update account_member set active = false, ended_at = now(), ended_by = $2
      where account_id = $1 and user_id = $2`,
    [accountId, userId],
  )
  if (r.rowCount !== 1) throw new Error('account_member row not found')
}

/** A new user who owns the account too, so another owner can leave it. */
export async function addSecondOwner(
  app: pg.ClientBase,
  owner: pg.ClientBase,
  accountId: string,
): Promise<User> {
  const user = await newUserWithSession(app)
  await addAccountMember(owner, accountId, user.id, 'owner')
  return user
}

export async function backendPid(client: pg.ClientBase): Promise<number> {
  const r = await client.query<{ pid: number }>('select pg_backend_pid() as pid')
  return r.rows[0]?.pid ?? -1
}

/**
 * Returns once the backend waits for a lock (never a fixed sleep), or `held` says that it waits
 * somewhere else; fails if it never does.
 */
export async function untilWaiting(
  owner: pg.ClientBase,
  pid: number,
  held: () => boolean = () => false,
): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    if (held()) return
    const r = await owner.query<{ waiting: boolean }>(
      `select wait_event_type = 'Lock' as waiting from pg_stat_activity where pid = $1`,
      [pid],
    )
    if (r.rows[0]?.waiting === true) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error('the statement never waited for a lock')
}
