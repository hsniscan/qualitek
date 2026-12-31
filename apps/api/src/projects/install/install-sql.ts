// The SQL of installing packages and undoing an installation, inside the project scope (decision
// 0012 §3 C, §5) or starting it with a company template (decision 0033 §4). Every statement names the project as well as relying on the row rules. Times that
// decide something (decided_at) are written with now() in SQL: the database accepts nothing else.
import { sql, type ProjectScope, type ScopedDb } from '@qualitek/db/query'

/** A project may install packages this many times; the last one cannot be undone (decision 0012 §3). */
export const INSTALL_LIMIT = 5

/** What operation.source_ref holds for a patch. */
const sourceRef = (patchId: string): string => `definition_patch:${patchId}`

function single<T>(rows: readonly T[], what: string): T {
  const row = rows[0]
  if (rows.length !== 1 || row === undefined) throw new Error(`${what} did not return one row`)
  return row
}

const json = (value: unknown): string => JSON.stringify(value)

export type LockResult =
  | {
      readonly locked: true
      readonly name: string
      readonly status: string
      readonly definitionId: string | null
    }
  | { readonly locked: false; readonly outcome: string }

/**
 * The first statement of both handlers: the account row, then the project row are locked until the
 * transaction ends, and the project is returned as it is under the lock. The wait for the locks is
 * one statement, so the pool's statement_timeout bounds all of it (then 503 service_busy), however
 * many short waits it is made of.
 */
export async function lockProject(
  tx: ScopedDb,
  tokenHash: Buffer,
  projectId: string,
): Promise<LockResult> {
  const { rows } = await sql<{
    readonly outcome: string
    readonly name: string | null
    readonly status: string | null
    readonly definition_id: string | null
  }>`
    select outcome, name, status, current_definition_id as definition_id
      from public.app_project_install_lock(${tokenHash}, ${projectId}::uuid)`.execute(tx)
  const { outcome, name, status, definition_id } = single(rows, 'app_project_install_lock')
  if (outcome !== 'locked') return { locked: false, outcome }
  if (name === null || status === null) {
    throw new Error('app_project_install_lock returned a malformed row')
  }
  return { locked: true, name, status, definitionId: definition_id }
}

export interface StoredPatch {
  readonly id: string
  readonly createdAt: Date
  readonly decidedBy: string | null
  readonly status: string
  readonly baseId: string | null
  readonly resultId: string | null
  readonly revertsId: string | null
  /** Ids in impact.packages; empty for a patch that is not an installation. */
  readonly packageIds: readonly string[]
  /** The company template the project was started with; null for anything else. */
  readonly templateId: string | null
  /** Whether a revert row points at this patch. */
  readonly reverted: boolean
}

/** An applied patch without a base version: the database lets only an installation have that form. */
export const isInstall = (patch: StoredPatch): patch is StoredPatch & { resultId: string } =>
  patch.baseId === null && patch.status === 'applied' && patch.resultId !== null

/** The patch with this id in this project, or undefined. */
export async function findPatch(
  tx: ScopedDb,
  projectId: string,
  patchId: string,
): Promise<StoredPatch | undefined> {
  const { rows } = await sql<StoredPatch>`
    select p.id, p.created_at as "createdAt", p.decided_by as "decidedBy", p.status,
           p.base_version_id as "baseId", p.result_version_id as "resultId",
           p.reverts_patch_id as "revertsId",
           array(select e.value ->> 'id'
                   from jsonb_array_elements(coalesce(p.impact -> 'packages', '[]'::jsonb)) e
                ) as "packageIds",
           p.impact #>> '{template,id}' as "templateId",
           exists (select 1 from definition_patch r
                    where r.project_id = p.project_id and r.reverts_patch_id = p.id) as reverted
      from definition_patch p
     where p.project_id = ${projectId}::uuid and p.id = ${patchId}::uuid`.execute(tx)
  return rows[0]
}

/** How many times packages were installed in the project, undone installations included. */
export async function countInstalls(tx: ScopedDb, projectId: string): Promise<number> {
  const { rows } = await sql<{ readonly n: number }>`
    select count(*)::int as n from definition_patch
     where project_id = ${projectId}::uuid and base_version_id is null
       and status = 'applied'`.execute(tx)
  return single(rows, 'count').n
}

/** Where the definition of a new project comes from. */
export type InstallSource = 'package_install' | 'template'

/** The new version's id; its number is one more than the project's highest. */
export async function insertVersion(
  tx: ScopedDb,
  scope: ProjectScope,
  definition: Readonly<Record<string, unknown>>,
  source: InstallSource,
): Promise<string> {
  const { rows } = await sql<{ readonly id: string }>`
    insert into definition_version
      (account_id, project_id, version_no, schema_version, document, source, created_by)
    select ${scope.accountId}::uuid, ${scope.projectId}::uuid, coalesce(max(version_no), 0) + 1,
           ${String(definition['schema_version'])}, ${json(definition)}::jsonb, ${source},
           ${scope.userId}::uuid
      from definition_version where project_id = ${scope.projectId}::uuid
    returning id`.execute(tx)
  return single(rows, 'definition_version insert').id
}

export interface InstallPatchRow {
  readonly id: string
  readonly versionId: string
  readonly patch: unknown
  readonly impact: unknown
}

/** The installation's patch row: its creation time, or null when another project uses the id. */
export async function insertInstallPatch(
  tx: ScopedDb,
  scope: ProjectScope,
  row: InstallPatchRow,
): Promise<Date | null> {
  const { rows } = await sql<{ readonly created_at: Date }>`
    insert into definition_patch
      (id, account_id, project_id, base_version_id, result_version_id, patch, status, impact,
       decided_by, decided_at, created_by)
    values (${row.id}::uuid, ${scope.accountId}::uuid, ${scope.projectId}::uuid, null,
            ${row.versionId}::uuid, ${json(row.patch)}::jsonb, 'applied',
            ${json(row.impact)}::jsonb, ${scope.userId}::uuid, now(), ${scope.userId}::uuid)
    on conflict (id) do nothing
    returning created_at`.execute(tx)
  return rows[0]?.created_at ?? null
}

export interface RevertPatchRow {
  readonly id: string
  readonly installId: string
  /** The version the installation wrote. */
  readonly versionId: string
  readonly rolesCleared: number
}

/** The revert row; false when another project uses the id. */
export async function insertRevertPatch(
  tx: ScopedDb,
  scope: ProjectScope,
  row: RevertPatchRow,
): Promise<boolean> {
  const { rows } = await sql<{ readonly id: string }>`
    insert into definition_patch
      (id, account_id, project_id, base_version_id, patch, status, reverts_patch_id, impact,
       decided_by, decided_at, created_by)
    values (${row.id}::uuid, ${scope.accountId}::uuid, ${scope.projectId}::uuid,
            ${row.versionId}::uuid, '{"ops": []}'::jsonb, 'reverted', ${row.installId}::uuid,
            ${json({ rolesCleared: row.rolesCleared })}::jsonb, ${scope.userId}::uuid, now(),
            ${scope.userId}::uuid)
    on conflict (id) do nothing
    returning id`.execute(tx)
  return rows.length === 1
}

/** The operation behind an installation (rule 5). */
export async function insertInstallOperation(
  tx: ScopedDb,
  scope: ProjectScope,
  patchId: string,
): Promise<void> {
  await sql`
    insert into operation (account_id, project_id, kind, actor_id, source_ref, created_by)
    values (${scope.accountId}::uuid, ${scope.projectId}::uuid, 'definition_change',
            ${scope.userId}::uuid, ${sourceRef(patchId)}, ${scope.userId}::uuid)`.execute(tx)
}

/** The operation behind an undo, pointing at the installation's one operation; throws without it. */
export async function insertRevertOperation(
  tx: ScopedDb,
  scope: ProjectScope,
  patchId: string,
  installId: string,
): Promise<void> {
  const ref = sourceRef(installId)
  const found = await sql<{ readonly id: string }>`
    select id from operation
     where project_id = ${scope.projectId}::uuid and source_ref = ${ref}`.execute(tx)
  const reverted = single(found.rows, 'the operation of the installation')
  await sql`
    insert into operation
      (account_id, project_id, kind, actor_id, source_ref, reverts_operation_id, created_by)
    values (${scope.accountId}::uuid, ${scope.projectId}::uuid, 'revert', ${scope.userId}::uuid,
            ${sourceRef(patchId)}, ${reverted.id}::uuid, ${scope.userId}::uuid)`.execute(tx)
}

/**
 * Puts the definition of the installation patchId in force (`activated`), or empties the project's
 * current definition when patchId undoes one (`emptied`); any other answer changed nothing. The
 * application role cannot write project.current_definition_id itself (decision 0014 §14). Called
 * after the patch's rows and before the roles.
 */
export async function setDefinition(
  tx: ScopedDb,
  tokenHash: Buffer,
  projectId: string,
  patchId: string,
): Promise<string> {
  const { rows } = await sql<{ readonly outcome: string }>`
    select outcome from public.app_install_set_definition(
             ${tokenHash}, ${projectId}::uuid, ${patchId}::uuid)`.execute(tx)
  return single(rows, 'app_install_set_definition').outcome
}

/** The same for the definition of a company template: the database compares the two documents. */
export async function setTemplateDefinition(
  tx: ScopedDb,
  tokenHash: Buffer,
  projectId: string,
  patchId: string,
  templateId: string,
): Promise<string> {
  const { rows } = await sql<{ readonly outcome: string }>`
    select outcome from public.app_template_set_definition(
             ${tokenHash}, ${projectId}::uuid, ${patchId}::uuid, ${templateId}::uuid)`.execute(tx)
  return single(rows, 'app_template_set_definition').outcome
}

/** Memberships, active or not, that carry a role: what app_project_uninstall_roles will empty. */
export async function countRoleHolders(tx: ScopedDb, projectId: string): Promise<number> {
  const { rows } = await sql<{ readonly n: number }>`
    select count(*)::int as n from project_member
     where project_id = ${projectId}::uuid and cardinality(role_keys) > 0`.execute(tx)
  return single(rows, 'count').n
}

export interface RolesResult {
  readonly outcome: string
  readonly roleKeys: readonly string[] | null
}

/** Gives the caller the installed definition's admin roles; the last write of an installation. */
export async function grantRoles(
  tx: ScopedDb,
  tokenHash: Buffer,
  projectId: string,
  patchId: string,
): Promise<RolesResult> {
  const { rows } = await sql<RolesResult>`
    select outcome, role_keys as "roleKeys"
      from public.app_project_install_roles(
             ${tokenHash}, ${projectId}::uuid, ${patchId}::uuid)`.execute(tx)
  return single(rows, 'app_project_install_roles')
}

export interface ClearResult {
  readonly outcome: string
  readonly rolesCleared: number | null
}

/** Empties every membership's roles; the last write of an undo. */
export async function clearRoles(
  tx: ScopedDb,
  tokenHash: Buffer,
  projectId: string,
  patchId: string,
): Promise<ClearResult> {
  const { rows } = await sql<ClearResult>`
    select outcome, roles_cleared as "rolesCleared"
      from public.app_project_uninstall_roles(
             ${tokenHash}, ${projectId}::uuid, ${patchId}::uuid)`.execute(tx)
  return single(rows, 'app_project_uninstall_roles')
}
