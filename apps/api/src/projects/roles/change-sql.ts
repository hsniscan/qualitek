// The SQL of a role change inside the project scope (decision 0014 §13, §14): what is asked before
// the lock and again under it, the lock, and the three rows a change leaves before the database puts
// it in force. Every statement names the project as well as relying on the row rules. decided_at is
// written with now() in SQL: app_definition_activate accepts nothing else. A change of a table (decision
// 0031, projects/tables) leaves the same three rows and takes the same lock, so it calls these functions
// too; its patch says so (about_table), and neither is ever taken for the other.
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { sql, type ProjectScope, type ScopedDb } from '@qualitek/db/query'
import type { AccessPerson } from '@qualitek/engine'
import { z } from 'zod'
import type { Caller } from '../../people/project-people-sql.ts'
import {
  count,
  DatabaseContractError,
  label,
  onlyRow,
  readRow,
  readRows,
  uuid,
} from '../../people/rows.ts'
import type { Label } from './labels.ts'
import { readOutcome, type FailureOf } from './outcomes.ts'

/** What operation.source_ref holds for a patch, as for an installation. */
const sourceRef = (patchId: string): string => `definition_patch:${patchId}`
const json = (value: unknown): string => JSON.stringify(value)
const object = z.custom<JsonObject>(
  (value) => typeof value === 'object' && value !== null && !Array.isArray(value),
)

/** The stored definition of a version of the project; throws when it has none with this id. */
export async function readDocument(
  tx: ScopedDb,
  projectId: string,
  versionId: string,
): Promise<JsonObject> {
  const fn = 'definition_version'
  const { rows } = await sql`
    select document from definition_version
     where project_id = ${projectId}::uuid and id = ${versionId}::uuid`.execute(tx)
  return readRow(fn, z.object({ document: object }), onlyRow(fn, rows)).document
}

// ------------------------------------------------------------------------------ patches that are there

const impactRow = z.object({
  action: z.string(),
  /** The intent as it was asked for; missing when a change was taken back. */
  change: z.custom<JsonValue>((value) => value !== undefined).optional(),
  role: z.string(),
  moved: count,
  cleared: count,
  revoked: count,
})
/** What a change of the roles says about itself in `impact`. */
export type StoredImpact = z.output<typeof impactRow>

export interface StoredChange {
  readonly id: string
  readonly at: Date
  readonly decidedBy: string | null
  readonly status: string
  /** Null: an installation. */
  readonly baseId: string | null
  readonly resultId: string | null
  readonly revertsId: string | null
  /** A column was added to a table, or taken back. */
  readonly aboutTable: boolean
  /** What it says about itself, as it is stored. */
  readonly told: unknown
  /** Null for a patch that changed no role: an installation or its undoing, a change of a table. */
  readonly impact: StoredImpact | null
}

const patchRow = z
  .object({
    id: uuid,
    created_at: z.date(),
    decided_by: uuid.nullable(),
    status: z.string(),
    base_version_id: uuid.nullable(),
    result_version_id: uuid.nullable(),
    reverts_patch_id: uuid.nullable(),
    impact: z.unknown(),
    about_table: z.boolean(),
  })
  .transform((row): StoredChange => {
    const impact = impactRow.safeParse(row.impact, { reportInput: false })
    return {
      id: row.id,
      at: row.created_at,
      decidedBy: row.decided_by,
      status: row.status,
      baseId: row.base_version_id,
      resultId: row.result_version_id,
      revertsId: row.reverts_patch_id,
      aboutTable: row.about_table,
      told: row.impact,
      impact: impact.success && !row.about_table ? impact.data : null,
    }
  })

const PATCH = sql`p.id, p.created_at, p.decided_by, p.status, p.base_version_id,
                  p.result_version_id, p.reverts_patch_id, p.impact, p.about_table`

/** The patch with this id in this project, or undefined. */
export async function findChange(
  tx: ScopedDb,
  projectId: string,
  patchId: string,
): Promise<StoredChange | undefined> {
  const { rows } = await sql`
    select ${PATCH} from definition_patch p
     where p.project_id = ${projectId}::uuid and p.id = ${patchId}::uuid`.execute(tx)
  return rows.length === 0 ? undefined : readRow('definition_patch', patchRow, rows[0])
}

/** The patches of one request for several columns, in their order (projects/tables/many-flow.ts). */
export async function findBatch(
  tx: ScopedDb,
  projectId: string,
  batchId: string,
): Promise<readonly StoredChange[]> {
  const { rows } = await sql`
    select ${PATCH} from definition_patch p
      join definition_version v on v.project_id = p.project_id and v.id = p.result_version_id
     where p.project_id = ${projectId}::uuid and p.about_table
       and p.impact #>> '{batch,id}' = ${batchId}
     order by v.version_no`.execute(tx)
  return readRows('definition_patch', patchRow, rows)
}

/** The patch that wrote this version, or undefined. */
export async function findWriter(
  tx: ScopedDb,
  projectId: string,
  versionId: string,
): Promise<StoredChange | undefined> {
  const { rows } = await sql`
    select ${PATCH} from definition_patch p
     where p.project_id = ${projectId}::uuid and p.result_version_id = ${versionId}::uuid
     order by p.id limit 1`.execute(tx)
  return rows.length === 0 ? undefined : readRow('definition_patch', patchRow, rows[0])
}

/** An applied change of the roles, not the installation nor a change of a table: only such a one can be taken back here. */
export const isRoleChange = (
  patch: StoredChange,
): patch is StoredChange & { baseId: string; resultId: string; impact: StoredImpact } =>
  patch.status === 'applied' &&
  !patch.aboutTable &&
  patch.baseId !== null &&
  patch.resultId !== null &&
  patch.impact !== null

/** What the role was called in a version, or null when the version has no such role. */
export async function readRoleLabel(
  tx: ScopedDb,
  projectId: string,
  versionId: string,
  role: string,
): Promise<Label | null> {
  const fn = 'definition_version'
  const { rows } = await sql`
    select document #> array['roles', ${role}::text, 'label'] as label from definition_version
     where project_id = ${projectId}::uuid and id = ${versionId}::uuid`.execute(tx)
  return readRow(fn, z.object({ label: label.nullable() }), onlyRow(fn, rows)).label
}

/** Changes of the roles, and beside them changes of a table, one project takes in 24 hours: their versions are never deleted. */
export const CHANGE_LIMIT = 50

/**
 * Seconds until the project takes another change of this kind, or null when it does now. Only changes count:
 * each can be taken back once, so that adds at most as many versions, and nobody has to live with a
 * mistake until the next day. Several columns that were asked for at once are one change (decision 0036 §2).
 */
export async function changeWait(
  tx: ScopedDb,
  projectId: string,
  aboutTable = false,
): Promise<number | null> {
  const { rows } = await sql`
    select date_part('epoch', max(p.created_at) + interval '24 hours' - now()) as wait
      from definition_patch p
     where p.project_id = ${projectId}::uuid and p.base_version_id is not null
       and p.about_table = ${aboutTable} and p.status = 'applied'
       and p.created_at > now() - interval '24 hours'
     group by coalesce(p.impact #>> '{batch,id}', p.id::text)
     order by max(p.created_at) desc offset ${CHANGE_LIMIT - 1} limit 1`.execute(tx)
  if (rows.length === 0) return null
  return readRow('definition_patch', z.object({ wait: z.number() }), rows[0]).wait
}

// --------------------------------------------------------------------------------------- under the lock

export type LockResult =
  | {
      readonly ok: true
      readonly level: 'owner' | 'manager'
      readonly status: string
      readonly definitionId: string | null
    }
  | { readonly ok: false; readonly outcome: FailureOf<'app_definition_lock'> }

const lockRow = z.object({
  level: z.enum(['owner', 'manager']),
  status: z.string(),
  current_definition_id: uuid.nullable(),
})

/**
 * Locks the account row and then the project row until the transaction ends, and says what is true
 * under them. One statement, so the pool's statement_timeout bounds the wait (then 503).
 */
export async function lockDefinition(
  tx: ScopedDb,
  { tokenHash, projectId }: Caller,
): Promise<LockResult> {
  const fn = 'app_definition_lock'
  const { rows } = await sql`
    select outcome, level, status, current_definition_id
      from public.app_definition_lock(${tokenHash}, ${projectId}::uuid)`.execute(tx)
  const row = onlyRow(fn, rows)
  const result = readOutcome(fn, row)
  if (!result.ok) return result
  const { level, status, current_definition_id: definitionId } = readRow(fn, lockRow, row)
  return { ok: true, level, status, definitionId }
}

const memberRow = z.object({ role_keys: z.array(z.string()), party_id: uuid.nullable() })

/** The person as the lock found them: their roles may not be those the request began with. */
export async function readPerson(
  tx: ScopedDb,
  { projectId, userId }: ProjectScope,
  level: 'owner' | 'manager',
): Promise<AccessPerson> {
  const { rows } = await sql`
    select role_keys, party_id from project_member
     where project_id = ${projectId}::uuid and user_id = ${userId}::uuid and active`.execute(tx)
  if (rows.length > 1) throw new DatabaseContractError('project_member', 'more than one row')
  const member = rows.length === 0 ? null : readRow('project_member', memberRow, rows[0])
  return {
    accountOwner: level === 'owner',
    isMember: member !== null,
    roleKeys: member?.role_keys ?? [],
    partyId: member?.party_id ?? null,
    people: level,
  }
}

export interface ChangeRow {
  readonly id: string
  readonly baseId: string
  /** The change that is taken back; null for an ordinary one. */
  readonly revertsId: string | null
  readonly definition: JsonObject
  readonly patch: unknown
  readonly impact: Readonly<Record<string, unknown>>
  /** A change of a table; without it one of the roles. */
  readonly aboutTable?: boolean
}

export interface WrittenChange {
  readonly versionId: string
  readonly at: Date
}

/** As a text column: the definition may write it as a number. */
const schemaVersion = (definition: JsonObject): string => {
  const version = definition['schema_version']
  return typeof version === 'string' ? version : json(version)
}

/** The operation that a change left; throws when it left none. */
async function operationOf(tx: ScopedDb, projectId: string, patchId: string): Promise<string> {
  const { rows } = await sql`
    select id from operation
     where project_id = ${projectId}::uuid and source_ref = ${sourceRef(patchId)}`.execute(tx)
  return readRow('operation', z.object({ id: uuid }), onlyRow('operation', rows)).id
}

/**
 * The version, its patch and the operation (rule 5), in this order; nothing is in force yet. Null
 * when another project uses the id: then the caller rolls back.
 */
export async function writeChange(
  tx: ScopedDb,
  { accountId, projectId, userId }: ProjectScope,
  { id, baseId, revertsId, definition, patch, impact, aboutTable = false }: ChangeRow,
): Promise<WrittenChange | null> {
  const undo = revertsId !== null
  const version = await sql`
    insert into definition_version
      (account_id, project_id, version_no, schema_version, document, source, parent_id, created_by)
    select ${accountId}::uuid, ${projectId}::uuid, max(version_no) + 1,
           ${schemaVersion(definition)}, ${json(definition)}::jsonb,
           ${undo ? 'revert' : 'screen'}, ${baseId}::uuid, ${userId}::uuid
      from definition_version where project_id = ${projectId}::uuid
    returning id`.execute(tx)
  const versionId = readRow(
    'definition_version',
    z.object({ id: uuid }),
    onlyRow('definition_version', version.rows),
  ).id
  const written = await sql`
    insert into definition_patch
      (id, account_id, project_id, base_version_id, result_version_id, patch, status,
       reverts_patch_id, impact, decided_by, decided_at, created_by, about_table)
    values (${id}::uuid, ${accountId}::uuid, ${projectId}::uuid, ${baseId}::uuid,
            ${versionId}::uuid, ${json(patch)}::jsonb, ${undo ? 'reverted' : 'applied'},
            ${revertsId}::uuid, ${json(impact)}::jsonb, ${userId}::uuid, now(), ${userId}::uuid,
            ${aboutTable})
    on conflict (id) do nothing
    returning created_at`.execute(tx)
  if (written.rows.length === 0) return null
  const { created_at: at } = readRow(
    'definition_patch',
    z.object({ created_at: z.date() }),
    written.rows[0],
  )
  const undone = undo ? await operationOf(tx, projectId, revertsId) : null
  await sql`
    insert into operation
      (account_id, project_id, kind, actor_id, source_ref, reverts_operation_id, created_by)
    values (${accountId}::uuid, ${projectId}::uuid, ${undo ? 'revert' : 'definition_change'},
            ${userId}::uuid, ${sourceRef(id)}, ${undone}::uuid, ${userId}::uuid)`.execute(tx)
  return { versionId, at }
}

const numbersRow = z.object({ moved: count, cleared: count, revoked: count })
export type Numbers = z.output<typeof numbersRow>

export type ActivateResult =
  | { readonly ok: true; readonly numbers: Numbers }
  | { readonly ok: false; readonly outcome: FailureOf<'app_definition_activate'> }

/** Puts the change in force and cleans up after a role that is gone; the last write. */
export async function activateChange(
  tx: ScopedDb,
  { tokenHash, projectId }: Caller,
  patchId: string,
  moveTo: string | null,
): Promise<ActivateResult> {
  const fn = 'app_definition_activate'
  const { rows } = await sql`
    select outcome, moved, cleared, revoked
      from public.app_definition_activate(
             ${tokenHash}, ${projectId}::uuid, ${patchId}::uuid, ${moveTo})`.execute(tx)
  const row = onlyRow(fn, rows)
  const result = readOutcome(fn, row)
  return result.ok ? { ok: true, numbers: readRow(fn, numbersRow, row) } : result
}
