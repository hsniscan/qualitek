// The SQL that only a change of a table has (decision 0031 §5, §7); what it shares with a change of the
// roles is in roles/change-sql.ts.
import type { JsonValue } from '@qualitek/definition'
import { sql, type ScopedDb } from '@qualitek/db/query'
import { z } from 'zod'
import type { Caller } from '../../people/project-people-sql.ts'
import { label, onlyRow, readRow } from '../../people/rows.ts'
import type { StoredChange } from '../roles/change-sql.ts'
import { ACTIVATE_FAILURES } from './outcomes.ts'

const told = z.object({
  action: z.enum(['add_column', 'rename_column', 'revert']),
  view: z.string(),
  type: z.string(),
  field: z.string(),
  /** Of add_column: the column as it was asked for, without the id it was given. */
  column: z.custom<JsonValue>((value) => value !== undefined).optional(),
  /** Of rename_column: the name as it was asked for, and the one of before. */
  label: z.string().optional(),
  was: label.optional(),
})
/** What a change of a table says about itself in `impact`. */
export type StoredTable = z.output<typeof told>

/** Null: the patch is not about a table. */
export const tableOf = (patch: StoredChange): StoredTable | null =>
  patch.aboutTable ? readRow('definition_patch', told, patch.told) : null

/** An applied change of a table: only such a one can be taken back. */
export type TableChange = StoredChange & { readonly baseId: string; readonly resultId: string }
export const isAppliedChange = (patch: StoredChange): patch is TableChange =>
  patch.aboutTable && patch.status === 'applied' && patch.baseId !== null && patch.resultId !== null

/**
 * Whether anything was ever written into the column, though it is empty again or its record lies in the
 * bin. `patchId`: the change that added it; what was written before it cannot be about it.
 */
export async function isColumnUsed(
  tx: ScopedDb,
  projectId: string,
  patchId: string,
  { type, field }: StoredTable,
): Promise<boolean> {
  const { rows } = await sql`
    select public.app_column_is_written(p.project_id, ${type}, ${field}, p.decided_at) as used
      from definition_patch p
     where p.project_id = ${projectId}::uuid and p.id = ${patchId}::uuid`.execute(tx)
  const fn = 'app_column_is_written'
  return readRow(fn, z.object({ used: z.boolean() }), onlyRow(fn, rows)).used
}

const activated = z.object({ outcome: z.enum(['activated', ...ACTIVATE_FAILURES]) })

/** Puts the change in force; the last write. */
export async function activateTable(
  tx: ScopedDb,
  { tokenHash, projectId }: Caller,
  patchId: string,
): Promise<z.output<typeof activated>['outcome']> {
  const fn = 'app_definition_activate_table'
  const { rows } = await sql`
    select outcome from public.app_definition_activate_table(
             ${tokenHash}, ${projectId}::uuid, ${patchId}::uuid)`.execute(tx)
  return readRow(fn, activated, onlyRow(fn, rows)).outcome
}
