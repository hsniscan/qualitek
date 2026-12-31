// Helpers for the package installation tests (decision 0012, İş 3c-2). Every value is made up
// (rule 9), role ids included: the functions find a role by its fields, never by its id (rule 1).
// The two flows below are what the API's handlers will do, statement by statement, as the
// application role inside a project scope; the caller opens and closes the transaction.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import type { User } from './accounts.ts'

/**
 * The functions of an installation the application role may run, with their identity arguments:
 * three of 0009 and app_install_set_definition of 0018.
 */
export const INSTALL_FUNCTIONS: Readonly<Record<string, string>> = {
  app_install_set_definition: 'p_token_hash bytea, p_project_id uuid, p_patch_id uuid',
  app_project_install_lock: 'p_token_hash bytea, p_project_id uuid',
  app_project_install_roles: 'p_token_hash bytea, p_project_id uuid, p_install_patch_id uuid',
  app_project_uninstall_roles: 'p_token_hash bytea, p_project_id uuid, p_revert_patch_id uuid',
}

/** Private routines of 0009: neither the application nor PUBLIC may run them. */
export const INSTALL_HELPERS: Readonly<Record<string, string>> = {
  app_project_install_owner: 'p_token_hash bytea, p_project_id uuid',
  definition_patch_install_rules: '',
}

/** A role with the three fields the admin criterion reads; any of them can be overridden. */
export const role = (over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> => ({
  definition: 'edit',
  manage_users: true,
  party_scope: 'all',
  ...over,
})

/** A made-up definition with one admin role and one ordinary role. */
export const SAMPLE_DOCUMENT = {
  schema_version: 1,
  roles: { sample_admin: role(), sample_viewer: role({ definition: 'none', manage_users: false }) },
}

export interface LockResult {
  readonly outcome: string
  readonly name: string | null
  readonly status: string | null
  readonly current_definition_id: string | null
}

export interface InstallRolesResult {
  readonly outcome: string
  readonly role_keys: string[] | null
}

export interface UninstallRolesResult {
  readonly outcome: string
  readonly roles_cleared: number | null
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

export const installLock = (
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string | null,
): Promise<LockResult> =>
  oneRow(client, 'select * from app_project_install_lock($1, $2)', [token, projectId])

export const installRoles = (
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string | null,
  patchId: string | null,
): Promise<InstallRolesResult> =>
  oneRow(client, 'select * from app_project_install_roles($1, $2, $3)', [token, projectId, patchId])

export const uninstallRoles = (
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string | null,
  patchId: string | null,
): Promise<UninstallRolesResult> =>
  oneRow(client, 'select * from app_project_uninstall_roles($1, $2, $3)', [
    token,
    projectId,
    patchId,
  ])

/** What app_install_set_definition answers. */
export const setDefinition = async (
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string | null,
  patchId: string | null,
): Promise<string> =>
  (
    await oneRow<{ outcome: string }>(
      client,
      'select * from app_install_set_definition($1, $2, $3)',
      [token, projectId, patchId],
    )
  ).outcome

export type InstallCall = (
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string | null,
) => Promise<{ readonly outcome: string }>

/** The four functions by name, called alike with an unknown patch (for the rules they share). */
export const CALLS: Readonly<Record<string, InstallCall>> = {
  app_install_set_definition: async (c, t, p) => ({
    outcome: await setDefinition(c, t, p, randomUUID()),
  }),
  app_project_install_lock: installLock,
  app_project_install_roles: (c, t, p) => installRoles(c, t, p, randomUUID()),
  app_project_uninstall_roles: (c, t, p) => uninstallRoles(c, t, p, randomUUID()),
}

export interface Place {
  readonly accountId: string
  readonly projectId: string
}

/** Opens a transaction in the project's scope, as runInProjectScope does. */
export async function beginScope(client: pg.ClientBase, at: Place): Promise<void> {
  await client.query('begin')
  await client.query(
    `select set_config('app.account_id', $1, true), set_config('app.project_id', $2, true)`,
    [at.accountId, at.projectId],
  )
}

export interface InstallRows {
  readonly patchId: string
  readonly versionId: string
}

/**
 * Writes the rows of an installation (version, patch, operation); the project's current definition
 * stays as it is. decidedAt (a timestamptz as text) replaces the transaction's own now() for the
 * tests that forge it.
 */
export async function writeInstallRows(
  client: pg.ClientBase,
  user: User,
  at: Place,
  document: unknown = SAMPLE_DOCUMENT,
  decidedAt: string | null = null,
  source: 'package_install' | 'template' = 'package_install',
): Promise<InstallRows> {
  const patchId = randomUUID()
  const version = await oneRow<{ id: string }>(
    client,
    `insert into definition_version (account_id, project_id, version_no, schema_version, document,
                                     source, created_by)
     select $1, $2, coalesce(max(version_no), 0) + 1, '1', $3, $5, $4
       from definition_version where project_id = $2
     returning id`,
    [at.accountId, at.projectId, JSON.stringify(document), user.id, source],
  )
  await client.query(
    `insert into definition_patch (id, account_id, project_id, base_version_id, result_version_id,
                                   patch, status, decided_by, decided_at, created_by)
     values ($1, $2, $3, null, $4, '{"ops": [{"op": "add", "path": "/roles", "value": {}}]}',
             'applied', $5, coalesce($6::pg_catalog.timestamptz, now()), $5)`,
    [patchId, at.accountId, at.projectId, version.id, user.id, decidedAt],
  )
  await client.query(
    `insert into operation (account_id, project_id, kind, actor_id, source_ref, created_by)
     values ($1, $2, 'definition_change', $3, $4, $3)`,
    [at.accountId, at.projectId, user.id, `definition_patch:${patchId}`],
  )
  return { patchId, versionId: version.id }
}

/** Everything of an installation but the roles: its rows, then the definition put in force. */
export async function writeInstall(
  client: pg.ClientBase,
  user: User,
  at: Place,
  document: unknown = SAMPLE_DOCUMENT,
  decidedAt: string | null = null,
): Promise<InstallRows> {
  const rows = await writeInstallRows(client, user, at, document, decidedAt)
  const outcome = await setDefinition(client, user.token, at.projectId, rows.patchId)
  if (outcome !== 'activated') throw new Error(`set definition: ${outcome}`)
  return rows
}

/** Writes the rows of a revert (revert patch, operation); the current definition stays. */
export async function writeRevertRows(
  client: pg.ClientBase,
  user: User,
  at: Place,
  install: InstallRows,
  decidedAt: string | null = null,
): Promise<string> {
  const revertId = randomUUID()
  await client.query(
    `insert into definition_patch (id, account_id, project_id, base_version_id, patch, status,
                                   reverts_patch_id, decided_by, decided_at, created_by)
     values ($1, $2, $3, $4, '{"ops": []}', 'reverted', $5, $6, coalesce($7::pg_catalog.timestamptz, now()),
             $6)`,
    [revertId, at.accountId, at.projectId, install.versionId, install.patchId, user.id, decidedAt],
  )
  await client.query(
    `insert into operation (account_id, project_id, kind, actor_id, source_ref, created_by,
                            reverts_operation_id)
     select $1, $2, 'revert', $3, $4, $3, o.id
       from operation o where o.project_id = $2 and o.source_ref = $5`,
    [
      at.accountId,
      at.projectId,
      user.id,
      `definition_patch:${revertId}`,
      `definition_patch:${install.patchId}`,
    ],
  )
  return revertId
}

/** Everything of a revert but the roles: its rows, then the definition emptied. */
export async function writeRevert(
  client: pg.ClientBase,
  user: User,
  at: Place,
  install: InstallRows,
  decidedAt: string | null = null,
): Promise<string> {
  const revertId = await writeRevertRows(client, user, at, install, decidedAt)
  const outcome = await setDefinition(client, user.token, at.projectId, revertId)
  if (outcome !== 'emptied') throw new Error(`empty definition: ${outcome}`)
  return revertId
}

/**
 * Points the project at a version, or at none, as the database owner: a state no function of an
 * installation makes. The application role is refused (0018).
 */
export async function pointAt(
  owner: pg.ClientBase,
  at: Place,
  versionId: string | null,
): Promise<void> {
  await owner.query('update project set current_definition_id = $1 where id = $2', [
    versionId,
    at.projectId,
  ])
}

/**
 * How every path that writes to a project table must begin (decision 0011 §4): lock the project
 * row FOR SHARE and read current_definition_id under that lock. The caller writes nothing when it
 * is null. The transaction stays open.
 */
export async function enterWriter(client: pg.ClientBase, at: Place): Promise<string | null> {
  await beginScope(client, at)
  const row = await oneRow<{ current_definition_id: string | null }>(
    client,
    'select current_definition_id from project where id = $1 for share',
    [at.projectId],
  )
  return row.current_definition_id
}

/** A record written under the definition enterWriter returned. */
export async function writeRecord(
  client: pg.ClientBase,
  user: User,
  at: Place,
  definitionId: string,
): Promise<string> {
  const id = randomUUID()
  await client.query(
    `insert into record (id, account_id, project_id, type, key, definition_version_id, created_by,
                         updated_by)
     values ($1, $2, $3, 'sample_type', $4, $5, $6, $6)`,
    [id, at.accountId, at.projectId, `key_${id}`, definitionId, user.id],
  )
  return id
}

/**
 * A whole installation in its own committed transaction; fails the test if it is refused.
 * beforeRoles runs once the definition is in force and the roles are not given yet.
 */
export async function install(
  client: pg.ClientBase,
  user: User,
  at: Place,
  document: unknown = SAMPLE_DOCUMENT,
  beforeRoles: () => Promise<unknown> = () => Promise.resolve(),
): Promise<InstallRows & { readonly roleKeys: string[] | null }> {
  await beginScope(client, at)
  try {
    const lock = await installLock(client, user.token, at.projectId)
    if (lock.outcome !== 'locked') throw new Error(`lock: ${lock.outcome}`)
    const rows = await writeInstall(client, user, at, document)
    await beforeRoles()
    const granted = await installRoles(client, user.token, at.projectId, rows.patchId)
    if (granted.outcome !== 'granted') throw new Error(`install: ${granted.outcome}`)
    await client.query('commit')
    return { ...rows, roleKeys: granted.role_keys }
  } catch (error) {
    await client.query('rollback')
    throw error
  }
}

/** A whole revert in its own transaction: committed only when the roles were cleared. */
export async function revert(
  client: pg.ClientBase,
  user: User,
  at: Place,
  rows: InstallRows,
): Promise<UninstallRolesResult & { readonly revertId: string }> {
  await beginScope(client, at)
  try {
    const lock = await installLock(client, user.token, at.projectId)
    if (lock.outcome !== 'locked') throw new Error(`lock: ${lock.outcome}`)
    const revertId = await writeRevert(client, user, at, rows)
    const cleared = await uninstallRoles(client, user.token, at.projectId, revertId)
    await client.query(cleared.outcome === 'cleared' ? 'commit' : 'rollback')
    return { ...cleared, revertId }
  } catch (error) {
    await client.query('rollback')
    throw error
  }
}

export interface Member {
  readonly user_id: string
  readonly role_keys: string[]
  readonly party_id: string | null
  readonly active: boolean
}

/** The project's memberships, read by the owner, in user id order. */
export async function members(owner: pg.ClientBase, projectId: string): Promise<readonly Member[]> {
  return (
    await owner.query<Member>(
      `select user_id, role_keys, party_id, active from project_member
        where project_id = $1 order by user_id`,
      [projectId],
    )
  ).rows
}
