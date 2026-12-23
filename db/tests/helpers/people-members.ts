// Calls of the member functions of 0015 (decision 0013, İş 3d-2b) and what the tests read back.
// Every value is made up (rule 9). The functions run as the application role; the owner only
// prepares and reads.
import type pg from 'pg'
import { newProject } from './accounts.ts'
import type { User } from './accounts.ts'
import { install } from './install.ts'
import type { Firm } from './membership.ts'
import { ROLES, emailOf, invite } from './people.ts'
import type { InvitationFields } from './people.ts'

/** NOWAIT or lock_timeout found the row locked. */
export const LOCK_NOT_AVAILABLE = '55P03'

type Id = string | null
type Token = Buffer | null

async function onlyRow<T extends pg.QueryResultRow>(
  client: pg.ClientBase,
  sql: string,
  values: readonly unknown[],
): Promise<T> {
  const r = await client.query<T>(sql, [...values])
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined) throw new Error(`not one row: ${sql}`)
  return row
}

/** The outcome of a function that answers one row with nothing else. */
async function outcomeOf(
  client: pg.ClientBase,
  call: string,
  values: readonly unknown[],
): Promise<string> {
  const row = await onlyRow<{ outcome: string }>(client, `select * from ${call}`, values)
  if (Object.keys(row).length !== 1) throw new Error(`more than an outcome: ${call}`)
  return row.outcome
}

/** expectActive: whether the caller saw the member as active. */
export const memberSet = (
  client: pg.ClientBase,
  token: Token,
  projectId: Id,
  memberId: Id,
  roles: readonly string[] | null,
  partyId: Id = null,
  expectActive: boolean | null = true,
): Promise<string> =>
  outcomeOf(client, 'app_project_member_set($1, $2, $3, $4, $5, $6)', [
    token,
    projectId,
    memberId,
    roles,
    partyId,
    expectActive,
  ])

export const memberDeactivate = (
  client: pg.ClientBase,
  token: Token,
  projectId: Id,
  memberId: Id,
): Promise<string> =>
  outcomeOf(client, 'app_project_member_deactivate($1, $2, $3)', [token, projectId, memberId])

export const projectJoin = (
  client: pg.ClientBase,
  token: Token,
  projectId: Id,
  roles: readonly string[] | null,
  partyId: Id = null,
): Promise<string> =>
  outcomeOf(client, 'app_project_join($1, $2, $3, $4)', [token, projectId, roles, partyId])

export interface ProjectMember {
  readonly member_id: string
  readonly user_id: string
  readonly display_name: string
  readonly email: string
  readonly role_keys: string[]
  readonly party_id: string | null
  readonly active: boolean
  readonly is_account_owner: boolean
  readonly person_removed: boolean
  readonly activated_at: Date
  readonly can_change: boolean
}

export const projectMembers = async (
  client: pg.ClientBase,
  token: Token,
  projectId: Id,
): Promise<readonly ProjectMember[]> =>
  (
    await client.query<ProjectMember>('select * from app_project_members($1, $2)', [
      token,
      projectId,
    ])
  ).rows

export interface PersonProject {
  readonly id: string
  readonly name: string
  readonly active: boolean
  readonly deleted: boolean
  readonly party: { readonly id: string; readonly name: string; readonly kind: string } | null
  readonly roles: readonly { readonly key: string; readonly label: unknown }[]
  readonly sole_manager: boolean
}

export interface AccountPerson {
  readonly user_id: string
  readonly display_name: string
  readonly email: string
  readonly is_owner: boolean
  readonly active: boolean
  readonly person_removed: boolean
  readonly open_invitations: number
  readonly projects: readonly PersonProject[]
}

export const accountPeople = async (
  client: pg.ClientBase,
  token: Token,
  accountId: Id,
): Promise<readonly AccountPerson[]> =>
  (
    await client.query<AccountPerson>('select * from app_account_people($1, $2)', [
      token,
      accountId,
    ])
  ).rows

export interface RemoveResult {
  readonly outcome: string
  readonly projects: number | null
  readonly invitations: number | null
}

export const personRemove = (
  client: pg.ClientBase,
  token: Token,
  accountId: Id,
  userId: Id,
): Promise<RemoveResult> =>
  onlyRow(client, 'select * from app_account_person_remove($1, $2, $3)', [token, accountId, userId])

/** A refusal of app_account_person_remove: the outcome alone. */
export const refused = (outcome: string): RemoveResult => ({
  outcome,
  projects: null,
  invitations: null,
})
export const removed = (projects: number, invitations: number): RemoveResult => ({
  outcome: 'removed',
  projects,
  invitations,
})

export interface MemberRow {
  readonly id: string
  readonly role_keys: string[]
  readonly party_id: string | null
  readonly active: boolean
  readonly activated_at: Date
  readonly created_at: Date
  readonly created_by: string
}

/** The stored membership of a person in the project; fails the test if there is none. */
export const memberRow = (
  owner: pg.ClientBase,
  projectId: string,
  user: Pick<User, 'id'>,
): Promise<MemberRow> =>
  onlyRow(
    owner,
    `select id, role_keys, party_id, active, activated_at, created_at, created_by
       from project_member where project_id = $1 and user_id = $2`,
    [projectId, user.id],
  )

export const memberId = async (
  owner: pg.ClientBase,
  projectId: string,
  user: Pick<User, 'id'>,
): Promise<string> => (await memberRow(owner, projectId, user)).id

/** Moves the beginning of a membership into the past, so a new beginning can be told apart. */
export async function backdate(owner: pg.ClientBase, projectId: string, user: User): Promise<void> {
  const r = await owner.query(
    `update project_member set activated_at = '2020-01-01T00:00:00Z'
      where project_id = $1 and user_id = $2`,
    [projectId, user.id],
  )
  if (r.rowCount !== 1) throw new Error('project_member row not found')
}

/** Another project of the firm in which the usual roles are installed. */
export async function sibling(app: pg.ClientBase, at: Firm, name?: string): Promise<Firm> {
  const projectId = await newProject(app, at.boss, at.accountId, name === undefined ? {} : { name })
  await install(app, at.boss, { accountId: at.accountId, projectId }, { roles: ROLES })
  return { ...at, projectId }
}

/** An invitation to a person who has an account, their address written in other letters. */
export const inviteUser = async (
  owner: pg.ClientBase,
  at: Firm,
  user: User,
  over: Omit<InvitationFields, 'email'>,
): Promise<string> =>
  invite(owner, at, { email: (await emailOf(owner, user)).toUpperCase(), ...over })

/** Closes or hides an invitation as the owner. */
export async function closeInvitation(
  owner: pg.ClientBase,
  id: string,
  how: 'accepted' | 'revoked' | 'hidden',
): Promise<void> {
  const set = {
    accepted: 'accepted_at = now(), accepted_by = created_by',
    revoked: 'revoked_at = now(), revoked_by = created_by',
    hidden: 'email = null, email_hidden_at = now()',
  }[how]
  await owner.query(`update invitation set ${set} where id = $1`, [id])
}

/** Which of these invitations are withdrawn, in the order asked. */
export async function withdrawn(
  owner: pg.ClientBase,
  ...ids: readonly string[]
): Promise<readonly boolean[]> {
  const r = await owner.query<{ id: string; revoked: boolean }>(
    'select id, revoked_at is not null as revoked from invitation where id = any($1::uuid[])',
    [ids],
  )
  const found = new Map(r.rows.map((row) => [row.id, row.revoked]))
  return ids.map((id) => {
    const revoked = found.get(id)
    if (revoked === undefined) throw new Error('no such invitation')
    return revoked
  })
}

/** Everything the functions could have written in these accounts, to compare before and after. */
export async function snapshot(
  owner: pg.ClientBase,
  ...accountIds: readonly string[]
): Promise<readonly unknown[]> {
  const tables = ['account_member', 'account_member_event', 'project_member', 'invitation']
  const found: unknown[] = []
  for (const table of [...tables, 'operation']) {
    const r = await owner.query<object>(
      `select * from ${table} where account_id = any($1::uuid[]) order by id`,
      [accountIds],
    )
    found.push(r.rows)
  }
  return found
}

/** Writes an account event as the owner, past the functions. */
export const writeEvent = (
  owner: pg.ClientBase,
  at: Firm,
  user: User,
  action: string,
): Promise<unknown> =>
  owner.query(
    `insert into account_member_event (account_id, user_id, action, created_by)
     values ($1, $2, $3, $4)`,
    [at.accountId, user.id, action, at.boss.id],
  )
