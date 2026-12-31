// Helpers for the tests of company templates (0042, decision 0033). Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import type { User } from './accounts.ts'
import { beginScope, installLock, installRoles, writeInstallRows } from './install.ts'
import type { InstallRows, Place } from './install.ts'
import { currentDefinition } from './role-change.ts'

/** The functions of 0042 and 0043 the application role may run, with their identity arguments. */
export const TEMPLATE_FUNCTIONS: Readonly<Record<string, string>> = {
  app_template_draft: 'p_token_hash bytea, p_project_id uuid',
  app_template_save:
    'p_token_hash bytea, p_project_id uuid, p_template_id uuid, p_name text, p_definition_id uuid',
  app_project_templates: 'p_token_hash bytea, p_project_id uuid',
  app_account_templates: 'p_token_hash bytea, p_account_id uuid',
  app_template_rename: 'p_token_hash bytea, p_account_id uuid, p_template_id uuid, p_name text',
  app_template_remove: 'p_token_hash bytea, p_account_id uuid, p_template_id uuid',
  app_template_for_project: 'p_token_hash bytea, p_project_id uuid, p_template_id uuid',
  app_template_set_definition:
    'p_token_hash bytea, p_project_id uuid, p_patch_id uuid, p_template_id uuid',
}

/** What 0042 keeps to itself: neither the application nor PUBLIC may run it. */
export const TEMPLATE_HELPERS: Readonly<Record<string, string>> = {
  account_template_guard: '',
  app_template_document: 'p_document jsonb',
  app_template_refusal: 'p_account uuid, p_name text, p_renamed uuid',
}

/** Live templates of one account, and all of them with the removed ones. */
export const LIVE_TEMPLATES = 20
export const ALL_TEMPLATES = 100

type Token = Buffer | null
type Id = string | null

async function rowOf<T extends pg.QueryResultRow>(
  client: pg.ClientBase,
  text: string,
  values: readonly unknown[],
): Promise<T> {
  const r = await client.query<T>(text, [...values])
  const row = r.rows[0]
  if (row === undefined || r.rows.length !== 1) throw new Error('not one row')
  return row
}

export interface Draft {
  readonly outcome: string
  readonly document: unknown
  readonly schema_version: string | null
  readonly definition_version_id: string | null
}
export const templateDraft = (client: pg.ClientBase, token: Token, projectId: Id): Promise<Draft> =>
  rowOf(client, 'select * from app_template_draft($1, $2)', [token, projectId])

export interface Saved {
  readonly outcome: string
  readonly template_id: string | null
  readonly name: string | null
  readonly created_at: Date | null
  readonly created_by: string | null
}
export interface SaveArgs {
  readonly id?: Id
  readonly name?: string | null
  readonly definition?: Id
}
/** As the server does: of the version in force, unless another one is given. */
export async function templateSave(
  client: pg.ClientBase,
  token: Token,
  projectId: Id,
  { id = randomUUID(), name = 'Örnek Şablon', definition = randomUUID() }: SaveArgs = {},
): Promise<Saved> {
  const values = [token, projectId, id, name, definition]
  return rowOf(client, 'select * from app_template_save($1, $2, $3, $4, $5)', values)
}

/** Saves the version in force, which the owner of the tables looks up; the id of the template. */
export async function newTemplate(
  app: pg.ClientBase,
  owner: pg.ClientBase,
  user: User,
  projectId: string,
  name = 'Örnek Şablon',
): Promise<string> {
  const definition = await currentDefinition(owner, projectId)
  const r = await templateSave(app, user.token, projectId, { name, definition })
  if (r.outcome !== 'saved' || r.template_id === null) throw new Error(`template: ${r.outcome}`)
  return r.template_id
}

export interface ProjectTemplate {
  readonly template_id: string
  readonly name: string
  readonly created_at: Date
  readonly created_by: string
}
export const projectTemplates = async (
  client: pg.ClientBase,
  token: Token,
  projectId: Id,
): Promise<readonly ProjectTemplate[]> =>
  (
    await client.query<ProjectTemplate>('select * from app_project_templates($1, $2)', [
      token,
      projectId,
    ])
  ).rows

export interface AccountTemplate {
  readonly template_id: string
  readonly name: string
  readonly created_at: Date
  readonly created_by_name: string | null
  readonly source_project_name: string
  readonly packages: unknown
}
export const accountTemplates = async (
  client: pg.ClientBase,
  token: Token,
  accountId: Id,
): Promise<readonly AccountTemplate[]> =>
  (
    await client.query<AccountTemplate>('select * from app_account_templates($1, $2)', [
      token,
      accountId,
    ])
  ).rows

export type Renamed = {
  readonly outcome: string
  readonly changed: boolean | null
} & { readonly [K in keyof AccountTemplate]: AccountTemplate[K] | null }

export const templateRename = (
  client: pg.ClientBase,
  token: Token,
  accountId: Id,
  id: Id,
  name: string | null = 'Yeni Ad',
): Promise<Renamed> =>
  rowOf(client, 'select * from app_template_rename($1, $2, $3, $4)', [token, accountId, id, name])

export interface Removed {
  readonly outcome: string
  readonly changed: boolean | null
}
export const templateRemove = (
  client: pg.ClientBase,
  token: Token,
  accountId: Id,
  id: Id,
): Promise<Removed> =>
  rowOf(client, 'select * from app_template_remove($1, $2, $3)', [token, accountId, id])

export interface ForProject {
  readonly outcome: string
  readonly name: string | null
  readonly document: Readonly<Record<string, unknown>> | null
}
export const templateForProject = (
  client: pg.ClientBase,
  token: Token,
  projectId: Id,
  id: Id,
): Promise<ForProject> =>
  rowOf(client, 'select * from app_template_for_project($1, $2, $3)', [token, projectId, id])

export const templateSetDefinition = async (
  client: pg.ClientBase,
  token: Token,
  projectId: Id,
  patchId: Id,
  id: Id,
): Promise<string> =>
  (
    await rowOf<{ outcome: string }>(
      client,
      'select * from app_template_set_definition($1, $2, $3, $4)',
      [token, projectId, patchId, id],
    )
  ).outcome

/** The document of the template with the name of the project, as the server writes it. */
export async function namedDocument(
  owner: pg.ClientBase,
  projectId: string,
  id: string,
): Promise<Readonly<Record<string, unknown>>> {
  const { document } = await rowOf<{ document: Readonly<Record<string, unknown>> }>(
    owner,
    `select jsonb_set(t.document, '{project,name}', to_jsonb(p.name)) as document
       from account_template as t, project as p where t.id = $1 and p.id = $2`,
    [id, projectId],
  )
  return document
}

/**
 * What the server does inside the scope to start a project with a template, statement by statement:
 * committed when the owner has got the roles, otherwise undone, with the answer that stopped it.
 */
export async function applyTemplate(
  client: pg.ClientBase,
  user: User,
  at: Place,
  id: string,
  document: unknown,
): Promise<{ readonly outcome: string; readonly rows: InstallRows | null }> {
  await beginScope(client, at)
  let outcome = 'threw'
  let rows: InstallRows | null = null
  try {
    outcome = (await installLock(client, user.token, at.projectId)).outcome
    if (outcome === 'locked') {
      rows = await writeInstallRows(client, user, at, document, null, 'template')
      const { patchId } = rows
      outcome = await templateSetDefinition(client, user.token, at.projectId, patchId, id)
      if (outcome === 'activated') {
        outcome = (await installRoles(client, user.token, at.projectId, patchId)).outcome
      }
    }
  } finally {
    await client.query(outcome === 'granted' ? 'commit' : 'rollback')
  }
  return { outcome, rows }
}

export interface TemplateRow {
  readonly accountId: string
  readonly projectId?: string
  readonly by: string
  readonly name: string
  readonly removed?: boolean
}
/** A row written by the owner of the tables, past every rule of the functions. */
export async function templateRow(owner: pg.ClientBase, row: TemplateRow): Promise<string> {
  const id = randomUUID()
  await owner.query(
    `insert into account_template (id, account_id, name, document, schema_version, saved_name,
                                   source_project_id, source_project_name, created_by, deleted_at,
                                   deleted_by)
     values ($1, $2, $3, '{}', '1', $3, $4, 'Örnek Proje', $5,
             case when $6 then now() end, case when $6 then $5::uuid end)`,
    [id, row.accountId, row.name, row.projectId ?? randomUUID(), row.by, row.removed ?? false],
  )
  return id
}

/** The whole row as text, to see that nothing of it changed. */
export const storedTemplate = async (owner: pg.ClientBase, id: string): Promise<unknown> =>
  (
    await owner.query<{ row: unknown }>(
      'select to_jsonb(t) as row from account_template as t where t.id = $1',
      [id],
    )
  ).rows[0]?.row
