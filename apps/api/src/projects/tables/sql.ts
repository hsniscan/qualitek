// The SQL that only a change of a table has (decision 0031 §5, §7); what it shares with a change of the
// roles is in roles/change-sql.ts.
import type { JsonValue } from '@qualitek/definition'
import { sql, type ScopedDb } from '@qualitek/db/query'
import { z } from 'zod'
import type { Caller } from '../../people/project-people-sql.ts'
import { count, label, onlyRow, readRow } from '../../people/rows.ts'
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

/** What stands in rows of its own, not in the record, and what the program works out. */
const NOT_COUNTED: ReadonlySet<string> = new Set(['computed', 'rollup', 'table', 'link'])
/** A name in SQL is cut after this many letters (an id has none of two bytes); a field may have one letter more. */
const LONGEST_NAME = 63

export interface CountedField {
  readonly field: string
  /** As the definition writes it. */
  readonly type: string
}

/**
 * How many records of the type that are not in the bin have a value in each of these fields, in their order; null: it is
 * not counted. Asked about the whole project, whatever the person may read: whoever may change the roles is told the name
 * of every column on their page as well, and of what is written in one that is closed to them they learn this number and
 * nothing more. No field is asked for twice. The records are read once for all fields: to look into each of them again for every field took
 * two to eight times as long (100,000 records, ten fields).
 */
export async function filledCounts(
  tx: ScopedDb,
  projectId: string,
  type: string,
  fields: readonly CountedField[],
): Promise<readonly (number | null)[]> {
  const counted = fields.filter((one) => !NOT_COUNTED.has(one.type)).map(({ field }) => field)
  if (counted.length === 0) return fields.map(() => null)
  const isShort = counted.every((field) => field.length <= LONGEST_NAME)
  const values = sql.join(counted.map((field) => sql`${sql.id(field)} jsonb`))
  const unpacked = isShort
    ? sql`cross join lateral jsonb_to_record(r.data) as x(${values})`
    : sql.raw('')
  const numbers = counted.map((field, i) => {
    const value = isShort ? sql`x.${sql.id(field)}` : sql`(r.data -> ${field}::text)`
    const isFilled = sql`${value} not in ('null'::jsonb, '[]'::jsonb)`
    return sql`count(*) filter (where ${isFilled})::int as ${sql.id(`n${String(i)}`)}`
  })
  const { rows } = await sql`
    select ${sql.join(numbers)} from record r ${unpacked}
     where r.project_id = ${projectId}::uuid and r.type = ${type}
       and r.deleted_at is null`.execute(tx)
  const found = readRow('record', z.record(z.string(), count), onlyRow('record', rows))
  return fields.map(({ field }) => found[`n${String(counted.indexOf(field))}`] ?? null)
}

/** The same of one field, and of a link too: how many of the records lead somewhere by it. */
export async function filledCount(
  tx: ScopedDb,
  projectId: string,
  type: string,
  one: CountedField,
): Promise<number | null> {
  if (one.type !== 'link') return (await filledCounts(tx, projectId, type, [one]))[0] ?? null
  const { rows } = await sql`
    select count(distinct l.from_id)::int as filled
      from record_link l join record r on r.id = l.from_id and r.project_id = l.project_id
     where l.project_id = ${projectId}::uuid and l.field = ${one.field} and l.deleted_at is null
       and r.type = ${type} and r.deleted_at is null`.execute(tx)
  return readRow('record_link', z.object({ filled: count }), onlyRow('record_link', rows)).filled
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
