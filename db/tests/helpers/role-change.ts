// Helpers for the role change tests (decision 0014 §12 to §14, İş 4-5b). Every value is made up
// (rule 9), role ids included. The flow is what the API's handler will do, statement by statement,
// as the application role inside a project scope: lock, version, patch, operation, activation.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import type { User } from './accounts.ts'
import { beginScope } from './install.ts'
import type { Place } from './install.ts'

/** The functions of 0020 the application role may run, with their identity arguments. */
export const ROLE_CHANGE_FUNCTIONS: Readonly<Record<string, string>> = {
  app_definition_lock: 'p_token_hash bytea, p_project_id uuid',
  app_role_removal: 'p_token_hash bytea, p_project_id uuid, p_role_key text, p_move_to_role text',
  app_definition_activate:
    'p_token_hash bytea, p_project_id uuid, p_patch_id uuid, p_move_to_role text',
}

/** The private routines of 0020: neither the application nor PUBLIC may run them. */
export const ROLE_CHANGE_HELPERS: Readonly<Record<string, string>> = {
  app_role_is_admin: 'p_role jsonb',
  app_definition_editor: 'p_user uuid, p_project_id uuid',
  app_project_has_admin_member: 'p_project_id uuid, p_from_role text, p_move_to_role text',
  app_definition_editor_lock: 'p_token_hash bytea, p_project_id uuid',
  app_role_keys_moved: 'p_role_keys text[], p_from_role text, p_move_to_role text',
  app_role_removal_plan:
    'p_token_hash bytea, p_project_id uuid, p_actor uuid, p_level text, p_role_key text, ' +
    'p_move_to_role text',
  app_role_invitations_withdraw: 'p_project_id uuid, p_role_key text, p_actor uuid',
}

async function oneRow<T extends pg.QueryResultRow>(
  client: pg.ClientBase,
  sql: string,
  values: readonly unknown[],
): Promise<T> {
  const r = await client.query<T>(sql, [...values])
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined) throw new Error(`not one row: ${sql}`)
  return row
}

type Id = string | null
type Token = Buffer | null

export interface DefinitionLock {
  readonly outcome: string
  readonly level: string | null
  readonly status: string | null
  readonly current_definition_id: string | null
}

export const definitionLock = (
  client: pg.ClientBase,
  token: Token,
  projectId: Id,
): Promise<DefinitionLock> =>
  oneRow(client, 'select * from app_definition_lock($1, $2)', [token, projectId])

export interface Removal {
  readonly outcome: string
  readonly problem: string | null
  readonly blocked_members: string[] | null
  readonly moved: number | null
  readonly cleared: number | null
  readonly revoked: number | null
  readonly members: readonly { readonly id: string; readonly active: boolean }[] | null
  readonly invitations: string[] | null
}

export const roleRemoval = (
  client: pg.ClientBase,
  token: Token,
  projectId: Id,
  role: Id,
  moveTo: Id = null,
): Promise<Removal> =>
  oneRow(client, 'select * from app_role_removal($1, $2, $3, $4)', [token, projectId, role, moveTo])

export interface Activation {
  readonly outcome: string
  readonly moved: number | null
  readonly cleared: number | null
  readonly revoked: number | null
}

export const activate = (
  client: pg.ClientBase,
  token: Token,
  projectId: Id,
  patchId: Id,
  moveTo: Id = null,
): Promise<Activation> =>
  oneRow(client, 'select * from app_definition_activate($1, $2, $3, $4)', [
    token,
    projectId,
    patchId,
    moveTo,
  ])

/** A refusal of the activation: the outcome alone. */
export const refusedChange = (outcome: string): Activation => ({
  outcome,
  moved: null,
  cleared: null,
  revoked: null,
})
export const activated = (moved = 0, cleared = 0, revoked = 0): Activation => ({
  outcome: 'activated',
  moved,
  cleared,
  revoked,
})

export type Roles = Readonly<Record<string, unknown>>

/** The roles without these; every other one as it was. */
export const without = (roles: Roles, ...keys: readonly string[]): Roles =>
  Object.fromEntries(Object.entries(roles).filter(([key]) => !keys.includes(key)))

export const currentDefinition = async (client: pg.ClientBase, projectId: string): Promise<Id> =>
  (
    await oneRow<{ id: Id }>(
      client,
      'select current_definition_id as id from project where id = $1',
      [projectId],
    )
  ).id

/** The roles of the definition in force. */
export const currentRoles = async (client: pg.ClientBase, projectId: string): Promise<Roles> =>
  (
    await oneRow<{ roles: Roles }>(
      client,
      `select v.document -> 'roles' as roles from project p
         join definition_version v on v.id = p.current_definition_id where p.id = $1`,
      [projectId],
    )
  ).roles

/** What the rows of a change say; each is what an ordinary change of roles writes unless given. */
export interface ChangeForm {
  readonly document?: unknown
  /** The version the patch starts from; the definition in force unless given. */
  readonly base?: string
  readonly parent?: Id
  readonly source?: string
  readonly status?: 'proposed' | 'applied' | 'rejected' | 'reverted'
  readonly reverts?: Id
  readonly decidedBy?: User
  /** A timestamptz as text in place of the transaction's own now(). */
  readonly decidedAt?: string
  /** The patch is about a table (0031); one of the roles unless given. */
  readonly aboutTable?: boolean
}

export interface ChangeRows {
  readonly patchId: string
  readonly versionId: string
  readonly baseId: string
}

/** Writes the version, the patch and the operation of a change; nothing is put in force. */
export async function writeChange(
  client: pg.ClientBase,
  user: User,
  at: Place,
  roles: Roles,
  form: ChangeForm = {},
): Promise<ChangeRows> {
  const baseId = form.base ?? (await currentDefinition(client, at.projectId))
  if (baseId === null) throw new Error('no definition to change')
  const status = form.status ?? 'applied'
  const { id: versionId } = await oneRow<{ id: string }>(
    client,
    `insert into definition_version (account_id, project_id, version_no, schema_version, document,
                                     source, parent_id, created_by)
     select $1, $2, max(version_no) + 1, '1', $3, $4, $5, $6
       from definition_version where project_id = $2
     returning id`,
    [
      at.accountId,
      at.projectId,
      JSON.stringify(form.document ?? { schema_version: 1, roles }),
      form.source ?? (status === 'reverted' ? 'revert' : 'screen'),
      form.parent === undefined ? baseId : form.parent,
      user.id,
    ],
  )
  const patchId = randomUUID()
  const writesVersion = status === 'applied' || status === 'reverted'
  await client.query(
    `insert into definition_patch (id, account_id, project_id, base_version_id, result_version_id,
                                   patch, status, reverts_patch_id, impact, decided_by, decided_at,
                                   created_by, about_table)
     values ($1, $2, $3, $4, $5, '{"ops": [{"op": "add", "path": "/roles/x", "value": {}}]}', $6,
             $7, '{"members": []}', case when $6 = 'proposed' then null else $8::uuid end,
             case when $6 = 'proposed' then null
                  else coalesce($9::pg_catalog.timestamptz, now()) end, $10, $11)`,
    [
      patchId,
      at.accountId,
      at.projectId,
      baseId,
      writesVersion ? versionId : null,
      status,
      form.reverts ?? null,
      (form.decidedBy ?? user).id,
      form.decidedAt ?? null,
      user.id,
      form.aboutTable ?? false,
    ],
  )
  // An undoing names an operation of this project; one forged to undo a patch of another project
  // names the last that is not undone.
  await client.query(
    `insert into operation (account_id, project_id, kind, actor_id, source_ref, created_by,
                            reverts_operation_id)
     values ($1, $2, $3, $4, $5, $4,
             (select o.id from operation o
               where o.project_id = $2 and $6::text is not null
                 and not exists (select 1 from operation u where u.reverts_operation_id = o.id)
               order by (o.source_ref = $6) is true desc, o.id desc limit 1))`,
    [
      at.accountId,
      at.projectId,
      status === 'reverted' ? 'revert' : 'definition_change',
      user.id,
      `definition_patch:${patchId}`,
      status === 'reverted' ? `definition_patch:${form.reverts ?? ''}` : null,
    ],
  )
  return { patchId, versionId, baseId }
}

/** Writes the rows of taking a change back: its base again, as a new version. */
export async function writeUndo(
  client: pg.ClientBase,
  user: User,
  at: Place,
  change: ChangeRows,
  form: ChangeForm = {},
): Promise<ChangeRows> {
  const { document } = await oneRow<{ document: unknown }>(
    client,
    'select document from definition_version where id = $1',
    [change.baseId],
  )
  return writeChange(
    client,
    user,
    at,
    {},
    {
      document,
      status: 'reverted',
      reverts: change.patchId,
      ...form,
    },
  )
}

export interface Changed extends Activation {
  readonly rows: ChangeRows
}

type Write = (client: pg.ClientBase) => Promise<ChangeRows>

/** The whole flow in its own transaction: committed only when the change is in force. */
export async function flow(
  client: pg.ClientBase,
  user: User,
  at: Place,
  write: Write,
  moveTo: Id = null,
): Promise<Changed> {
  await beginScope(client, at)
  try {
    const lock = await definitionLock(client, user.token, at.projectId)
    if (lock.outcome !== 'locked') throw new Error(`lock: ${lock.outcome}`)
    const rows = await write(client)
    const answer = await activate(client, user.token, at.projectId, rows.patchId, moveTo)
    await client.query(answer.outcome === 'activated' ? 'commit' : 'rollback')
    return { ...answer, rows }
  } catch (error) {
    await client.query('rollback')
    throw error
  }
}

/** Makes these the roles of the project, as `user`. */
export const changeRoles = (
  client: pg.ClientBase,
  user: User,
  at: Place,
  roles: Roles,
  moveTo: Id = null,
): Promise<Changed> => flow(client, user, at, (c) => writeChange(c, user, at, roles), moveTo)

/** Takes one role away and moves its active members to another one. */
export const removeRole = async (
  client: pg.ClientBase,
  owner: pg.ClientBase,
  user: User,
  at: Place,
  role: string,
  moveTo: Id = null,
): Promise<Changed> =>
  changeRoles(client, user, at, without(await currentRoles(owner, at.projectId), role), moveTo)

/** Takes a change of roles back. */
export const undoChange = (
  client: pg.ClientBase,
  user: User,
  at: Place,
  change: ChangeRows,
): Promise<Changed> => flow(client, user, at, (c) => writeUndo(c, user, at, change))
