// Helpers for the account and project function tests (decision 0011, İş 3b). Every value is made
// up (rule 9). Users and sessions are created through auth_register, as the API does; anything
// the functions do not offer in 3b (a second member, a status change) is done by the owner.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { key32, register } from './auth.ts'

/**
 * The five functions of 0008, the one of 0025 and the three each of 0028 and 0037 the application role
 * may run, with their identity arguments.
 */
export const ACCOUNT_FUNCTIONS: Readonly<Record<string, string>> = {
  app_account_create: 'p_token_hash bytea, p_account_id uuid, p_name text',
  app_project_create:
    'p_token_hash bytea, p_project_id uuid, p_account_id uuid, p_name text, p_code text, ' +
    'p_timezone text',
  app_my_accounts: 'p_token_hash bytea',
  app_my_projects: 'p_token_hash bytea',
  app_project_access: 'p_token_hash bytea, p_project_id uuid',
  app_account_can_create: 'p_token_hash bytea',
  app_project_delete: 'p_token_hash bytea, p_account_id uuid, p_project_id uuid, p_name text',
  app_project_restore: 'p_token_hash bytea, p_account_id uuid, p_project_id uuid',
  app_my_deleted_projects: 'p_token_hash bytea',
  app_account_close: 'p_token_hash bytea, p_account_id uuid, p_name text',
  app_account_reopen: 'p_token_hash bytea, p_account_id uuid',
  app_my_closed_accounts: 'p_token_hash bytea',
  app_demo_project_open:
    'p_token_hash bytea, p_account_id uuid, p_project_id uuid, p_old_project_id uuid, p_name text, ' +
    'p_timezone text, p_sample text',
  app_demo_project_ready: 'p_token_hash bytea, p_account_id uuid, p_project_id uuid',
  app_demo_project_delete: 'p_token_hash bytea, p_account_id uuid, p_project_id uuid',
}

/** Private helpers of 0008, 0027, 0028 and 0039: neither the application nor PUBLIC may run them. */
export const ACCOUNT_HELPERS: Readonly<Record<string, string>> = {
  app_session_user_id: 'p_token_hash bytea',
  app_can_see_project: 'p_user uuid, p_project_id uuid',
  app_account_cap: 'p_user uuid',
  app_project_cap: 'p_account uuid',
  app_project_restore_until: 'p_deleted_at timestamp with time zone',
  app_name_as_read: 'p_name text',
  app_account_reopen_until: 'p_closed_at timestamp with time zone',
  app_account_cap_reached: 'p_user uuid',
  app_account_create_refusal: 'p_user uuid',
  app_project_trash_lock: 'p_token_hash bytea, p_account_id uuid, p_project_id uuid',
}

/** The pure label rule of 0008: the application may run it (CHECK constraints call it). */
export const LABEL_FUNCTION = 'qualitek_label_ok(p_value text, p_max integer)'

/** Raised by the 0008 guard when the migration owner cannot bypass row level security. */
export const OWNER_CANNOT_BYPASS = 'QK011'

/**
 * Raised by app_account_create and app_project_create outside READ COMMITTED: at a higher
 * isolation level the cap count would read the snapshot taken before the row lock (decision
 * 0011 §1).
 */
export const READ_COMMITTED_REQUIRED = 'QK012'

/** The ordinary cap of app_account_cap (0025, 0027, decision 0017 §8); it was 3 in 0010. */
export const ACCOUNTS_PER_USER = 1
/** The ordinary cap of app_project_cap (0010, 0027; decision 0011, "Sonradan karara bağlananlar" 4). */
export const PROJECTS_PER_ACCOUNT = 10

export interface User {
  readonly id: string
  readonly token: Buffer
}

/** Registers a user through auth_register and returns its id and session token hash. */
export async function newUserWithSession(app: pg.ClientBase): Promise<User> {
  const r = await register(app)
  if (r.result.outcome !== 'created' || r.result.user_id === null) {
    throw new Error(`auth_register: ${r.result.outcome}`)
  }
  return { id: r.result.user_id, token: r.token }
}

/** A fresh session for an existing user, inserted by the owner. */
export async function extraSession(
  owner: pg.ClientBase,
  userId: string,
  over: Partial<{ expiresIn: string; lastSeenAgo: string; revoked: boolean }> = {},
): Promise<Buffer> {
  const token = key32()
  await owner.query(
    `insert into app_session (user_id, token_hash, expires_at, last_seen_at, revoked_at)
     values ($1, $2, now() + $3::interval, now() - $4::interval,
             case when $5 then now() end)`,
    [
      userId,
      token,
      over.expiresIn ?? '30 days',
      over.lastSeenAgo ?? '0 seconds',
      over.revoked ?? false,
    ],
  )
  return token
}

export interface AccountResult {
  readonly outcome: string
  readonly account_id: string | null
  readonly name: string | null
  readonly status: string | null
  readonly created_at: Date | null
}

export async function accountCreate(
  client: pg.ClientBase,
  token: Buffer | null,
  name: string | null = 'Örnek Firma Hesabı',
  id: string | null = randomUUID(),
): Promise<AccountResult> {
  const r = await client.query<AccountResult>('select * from app_account_create($1, $2, $3)', [
    token,
    id,
    name,
  ])
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined) throw new Error('app_account_create: not one row')
  return row
}

/** Creates an account and returns its id; fails the test if it is not created. */
export async function newAccount(
  client: pg.ClientBase,
  user: User,
  name?: string,
): Promise<string> {
  const r = await accountCreate(client, user.token, name)
  if (r.outcome !== 'created' || r.account_id === null) throw new Error(`account: ${r.outcome}`)
  return r.account_id
}

/**
 * The rows app_account_create writes (a test compares the two), inserted by the owner: for tests in
 * which one person has more accounts than the cap allows.
 */
export async function accountRow(
  owner: pg.ClientBase,
  userId: string,
  name = 'Örnek Firma Hesabı',
): Promise<string> {
  const id = randomUUID()
  await owner.query(
    `with a as (insert into account (id, name, created_by) values ($1, $2, $3))
     insert into account_member (account_id, user_id, account_role, created_by)
     values ($1, $3, 'owner', $3)`,
    [id, name, userId],
  )
  return id
}

/** What the page is told: whether the person could create an account now (0025). */
export async function canCreateAccount(
  client: pg.ClientBase,
  token: Buffer | null,
): Promise<boolean | null> {
  const r = await client.query<{ answer: boolean | null }>(
    'select app_account_can_create($1) as answer',
    [token],
  )
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined) {
    throw new Error('app_account_can_create: not one row')
  }
  return row.answer
}

export interface ProjectArgs {
  readonly id?: string | null
  readonly name?: string | null
  readonly code?: string | null
  readonly timezone?: string | null
}

export interface ProjectResult {
  readonly outcome: string
  readonly project_id: string | null
  readonly name: string | null
  readonly code: string | null
  readonly timezone: string | null
  readonly status: string | null
  readonly created_at: Date | null
  readonly retry_after_seconds: number | null
}

export async function projectCreate(
  client: pg.ClientBase,
  token: Buffer | null,
  accountId: string | null,
  a: ProjectArgs = {},
): Promise<ProjectResult> {
  const r = await client.query<ProjectResult>(
    'select * from app_project_create($1, $2, $3, $4, $5, $6)',
    [
      token,
      a.id === undefined ? randomUUID() : a.id,
      accountId,
      a.name === undefined ? 'Örnek Proje' : a.name,
      a.code === undefined ? null : a.code,
      a.timezone === undefined ? 'Europe/Istanbul' : a.timezone,
    ],
  )
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined) throw new Error('app_project_create: not one row')
  return row
}

/** Creates a project and returns its id; fails the test if it is not created. */
export async function newProject(
  client: pg.ClientBase,
  user: User,
  accountId: string,
  a: ProjectArgs = {},
): Promise<string> {
  const r = await projectCreate(client, user.token, accountId, a)
  if (r.outcome !== 'created' || r.project_id === null) throw new Error(`project: ${r.outcome}`)
  return r.project_id
}

/**
 * The rows app_project_create writes (a test compares the two), inserted by the owner: for test
 * files that need more projects in one account than the cap allows.
 */
export async function projectRow(
  owner: pg.ClientBase,
  userId: string,
  accountId: string,
  name = 'Örnek Proje',
): Promise<string> {
  const id = randomUUID()
  await owner.query(
    `with p as (
       insert into project (id, account_id, name, timezone, created_by)
       values ($1, $2, $3, 'Europe/Istanbul', $4)
     )
     insert into project_member (account_id, project_id, user_id, role_keys, created_by)
     values ($2, $1, $4, '{}', $4)`,
    [id, accountId, name, userId],
  )
  return id
}

export interface MyAccount {
  readonly account_id: string
  readonly name: string
  readonly status: string
  readonly account_role: string | null
}

export async function myAccounts(
  client: pg.ClientBase,
  token: Buffer | null,
): Promise<readonly MyAccount[]> {
  return (await client.query<MyAccount>('select * from app_my_accounts($1)', [token])).rows
}

export interface MyProject {
  readonly project_id: string
  readonly account_id: string
  readonly name: string
  readonly code: string | null
  readonly timezone: string
  readonly status: string
  readonly has_definition: boolean
  readonly created_at: Date
  readonly is_demo: boolean
  readonly demo_ready: boolean
}

export async function myProjects(
  client: pg.ClientBase,
  token: Buffer | null,
): Promise<readonly MyProject[]> {
  return (await client.query<MyProject>('select * from app_my_projects($1)', [token])).rows
}

/** The ids of the user's projects, sorted (for set comparisons). */
export async function myProjectIds(
  client: pg.ClientBase,
  token: Buffer,
): Promise<readonly string[]> {
  return (await myProjects(client, token)).map((p) => p.project_id).toSorted()
}

export interface Access {
  readonly account_id: string
  readonly account_role: string | null
  readonly is_member: boolean
  readonly role_keys: string[]
  readonly party_id: string | null
  readonly project_status: string
  readonly has_definition: boolean
  readonly current_definition_id: string | null
}

export async function projectAccess(
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string | null,
): Promise<readonly Access[]> {
  return (
    await client.query<Access>('select * from app_project_access($1, $2)', [token, projectId])
  ).rows
}

/** Adds an account membership as the owner (3b has no function for it; 3d brings one). */
export async function addAccountMember(
  owner: pg.ClientBase,
  accountId: string,
  userId: string,
  role: 'owner' | 'project_manager' | 'member',
): Promise<void> {
  await owner.query(
    `insert into account_member (account_id, user_id, account_role, created_by)
     values ($1, $2, $3, $2)`,
    [accountId, userId, role],
  )
}

/** Adds (or reactivates) a project membership as the owner. */
export async function addProjectMember(
  owner: pg.ClientBase,
  projectId: string,
  userId: string,
  roleKeys: readonly string[] = [],
): Promise<void> {
  await owner.query(
    `insert into project_member (account_id, project_id, user_id, role_keys, created_by)
     select p.account_id, p.id, $2, $3, $2 from project p where p.id = $1
     on conflict (project_id, user_id) do update set active = true, role_keys = excluded.role_keys`,
    [projectId, userId, roleKeys],
  )
}

export async function setProjectMemberActive(
  owner: pg.ClientBase,
  projectId: string,
  userId: string,
  active: boolean,
): Promise<void> {
  const r = await owner.query(
    'update project_member set active = $3 where project_id = $1 and user_id = $2',
    [projectId, userId, active],
  )
  if (r.rowCount !== 1) throw new Error('project_member row not found')
}

export async function setAccountStatus(
  owner: pg.ClientBase,
  accountId: string,
  status: 'active' | 'suspended' | 'closed',
): Promise<void> {
  await owner.query('update account set status = $2 where id = $1', [accountId, status])
}

export async function setProjectStatus(
  owner: pg.ClientBase,
  projectId: string,
  status: 'active' | 'archived',
): Promise<void> {
  await owner.query('update project set status = $2 where id = $1', [projectId, status])
}

export interface Deletion {
  readonly outcome: string
  readonly restore_until: Date | null
  readonly changed: boolean | null
}

/** Deletes a project as an owner does, with the name written on the page. */
export async function projectDelete(
  client: pg.ClientBase,
  token: Buffer | null,
  accountId: string | null,
  projectId: string | null,
  name: string | null = 'Örnek Proje',
): Promise<Deletion> {
  const r = await client.query<Deletion>('select * from app_project_delete($1, $2, $3, $4)', [
    token,
    accountId,
    projectId,
    name,
  ])
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined) throw new Error('app_project_delete: not one row')
  return row
}

export interface Restoration {
  readonly outcome: string
  readonly code_dropped: boolean | null
  readonly changed: boolean | null
}

export async function projectRestore(
  client: pg.ClientBase,
  token: Buffer | null,
  accountId: string | null,
  projectId: string | null,
): Promise<Restoration> {
  const r = await client.query<Restoration>('select * from app_project_restore($1, $2, $3)', [
    token,
    accountId,
    projectId,
  ])
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined) throw new Error('app_project_restore: not one row')
  return row
}

export interface DeletedProject {
  readonly project_id: string
  readonly account_id: string
  readonly account_name: string
  readonly name: string
  readonly code: string | null
  readonly timezone: string
  readonly restore_until: Date
  readonly can_restore: boolean
}

export async function myDeletedProjects(
  client: pg.ClientBase,
  token: Buffer | null,
): Promise<readonly DeletedProject[]> {
  return (await client.query<DeletedProject>('select * from app_my_deleted_projects($1)', [token]))
    .rows
}

/** Deleted by its creator this long ago, written by the owner of the tables. */
export async function deletedAgo(
  owner: pg.ClientBase,
  projectId: string,
  ago: string,
): Promise<void> {
  await owner.query(
    `update project set deleted_at = now() - $2::interval, deleted_by = created_by where id = $1`,
    [projectId, ago],
  )
}

export interface Closing {
  readonly outcome: string
  readonly reopen_until: Date | null
  readonly changed: boolean | null
}

/** Closes a company account; the name of newAccount when none is given. */
export async function accountClose(
  client: pg.ClientBase,
  token: Buffer | null,
  accountId: string | null,
  name: string | null = 'Örnek Firma Hesabı',
): Promise<Closing> {
  const r = await client.query<Closing>('select * from app_account_close($1, $2, $3)', [
    token,
    accountId,
    name,
  ])
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined) throw new Error('app_account_close: not one row')
  return row
}

export interface Reopening {
  readonly outcome: string
  readonly changed: boolean | null
}

export async function accountReopen(
  client: pg.ClientBase,
  token: Buffer | null,
  accountId: string | null,
): Promise<Reopening> {
  const r = await client.query<Reopening>('select * from app_account_reopen($1, $2)', [
    token,
    accountId,
  ])
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined) throw new Error('app_account_reopen: not one row')
  return row
}

export interface ClosedAccount {
  readonly account_id: string
  readonly name: string
  readonly reopen_until: Date
}

export async function myClosedAccounts(
  client: pg.ClientBase,
  token: Buffer | null,
): Promise<readonly ClosedAccount[]> {
  return (await client.query<ClosedAccount>('select * from app_my_closed_accounts($1)', [token]))
    .rows
}

/** Closed by its creator this long ago, written by the owner of the tables. */
export async function closedAgo(
  owner: pg.ClientBase,
  accountId: string,
  ago: string,
): Promise<void> {
  await owner.query(
    `update account set status = 'closed', closed_at = now() - $2::interval, closed_by = created_by
      where id = $1`,
    [accountId, ago],
  )
}

/** The mark of a demo project and the only code it may have (0037). */
export const DEMO_SAMPLE = 'sample_log.1'
export const DEMO_CODE = 'DENEME'
/** Deleted demo projects an account may have before their rows are removed. */
export const DEMOS_WAITING = 3
/** The mark of a project was changed (0037). */
export const DEMO_MARK_FIXED = 'QK021'

export interface DemoArgs {
  readonly id?: string | null
  /** The demo project to delete in the same step. */
  readonly old?: string | null
  readonly name?: string | null
  readonly timezone?: string | null
  readonly sample?: string | null
}

export interface DemoResult {
  readonly outcome: string
  readonly project_id: string | null
  readonly name: string | null
  readonly code: string | null
  readonly timezone: string | null
  readonly status: string | null
  readonly created_at: Date | null
  readonly demo_ready: boolean | null
  readonly replaced: boolean | null
}

export async function demoOpen(
  client: pg.ClientBase,
  token: Buffer | null,
  accountId: string | null,
  a: DemoArgs = {},
): Promise<DemoResult> {
  const r = await client.query<DemoResult>(
    'select * from app_demo_project_open($1, $2, $3, $4, $5, $6, $7)',
    [
      token,
      accountId,
      a.id === undefined ? randomUUID() : a.id,
      a.old ?? null,
      a.name === undefined ? 'Deneme Projesi' : a.name,
      a.timezone === undefined ? 'Europe/Istanbul' : a.timezone,
      a.sample === undefined ? DEMO_SAMPLE : a.sample,
    ],
  )
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined)
    throw new Error('app_demo_project_open: not one row')
  return row
}

/** Opens the demo project of the account and returns its id; fails the test if it is not opened. */
export async function newDemo(
  client: pg.ClientBase,
  user: User,
  accountId: string,
  a: DemoArgs = {},
): Promise<string> {
  const r = await demoOpen(client, user.token, accountId, a)
  if (r.outcome !== 'created' || r.project_id === null) throw new Error(`demo: ${r.outcome}`)
  return r.project_id
}

/** A demo project written by the owner of the tables: open, or deleted this long ago. */
export async function demoRow(
  owner: pg.ClientBase,
  userId: string,
  accountId: string,
  ago: string | null = null,
): Promise<string> {
  const id = randomUUID()
  await owner.query(
    `insert into project (id, account_id, name, timezone, created_by, demo_sample, deleted_at,
                          deleted_by)
     values ($1, $2, 'Deneme Projesi', 'Europe/Istanbul', $3, $4, now() - $5::interval,
             case when $5 is not null then $3::uuid end)`,
    [id, accountId, userId, DEMO_SAMPLE, ago],
  )
  return id
}

export async function demoReady(
  client: pg.ClientBase,
  token: Buffer | null,
  accountId: string | null,
  projectId: string | null,
): Promise<string> {
  const r = await client.query<{ outcome: string }>(
    'select * from app_demo_project_ready($1, $2, $3)',
    [token, accountId, projectId],
  )
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined)
    throw new Error('app_demo_project_ready: not one row')
  return row.outcome
}

export interface DemoDeletion {
  readonly outcome: string
  readonly changed: boolean | null
}

export async function demoDelete(
  client: pg.ClientBase,
  token: Buffer | null,
  accountId: string | null,
  projectId: string | null,
): Promise<DemoDeletion> {
  const r = await client.query<DemoDeletion>('select * from app_demo_project_delete($1, $2, $3)', [
    token,
    accountId,
    projectId,
  ])
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined) {
    throw new Error('app_demo_project_delete: not one row')
  }
  return row
}
