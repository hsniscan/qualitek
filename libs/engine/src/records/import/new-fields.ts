/**
 * The columns that were added for an upload (decision 0036 §6): which of them the history of the definition bears out when
 * it is opened, and which are left empty once it is undone, so that the page can ask whether they shall go.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { DELETED } from '../../access/marks-of-change.ts'
import { inProject } from '../../access/sql-parts.ts'
import type { InProject } from '../../access/sql-parts.ts'
import { filledCounts } from '../read/filled-counts.ts'
import type { RecordReader } from '../read/load.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { EmptyColumns } from './contract.ts'

/** Of what the page says: the person added it, or brought it back, in the last day, and it is still there. */
export async function addedByPerson(
  tx: ScopedDb,
  { at, userId, definitionVersionId }: Pick<RecordWriter, 'at' | 'userId' | 'definitionVersionId'>,
  type: string,
  fields: readonly string[],
): Promise<readonly string[]> {
  if (fields.length === 0) return []
  const { rows } = await sql<{ field: string }>`
    select distinct p.impact ->> 'field' as field from definition_patch p
      join definition_version v on v.id = ${definitionVersionId}::uuid and ${inProject('v', at)}
     where ${inProject('p', at)} and p.about_table and p.status = 'applied'
       and p.decided_by = ${userId}::uuid and p.created_at > now() - interval '1 day'
       and p.impact ->> 'action' in ('add_column', 'restore_column')
       and p.impact ->> 'type' = ${type} and p.impact ->> 'field' = any (${fields}::text[])
       and v.document #> array['record_types', ${type}::text, 'fields', p.impact ->> 'field'] is not null
     order by 1`.execute(tx)
  return rows.map(({ field }) => field)
}

/**
 * Of these fields those nobody would miss: no record that is not in the bin has a value, a text or a question in them,
 * and nobody but uploads that are undone as a whole has ever written there. A record of the bin counts unless it was the
 * undoing of such an upload that put it there.
 */
export async function emptyFields(
  tx: ScopedDb,
  at: InProject,
  { type, fields }: { readonly type: string; readonly fields: readonly string[] },
): Promise<readonly string[]> {
  if (fields.length === 0) return []
  const counted = fields.map((field) => ({ field, type: '' }))
  const counts = await filledCounts(tx, at.projectId, type, counted)
  const left = fields.filter((_, i) => counts[i] === 0)
  if (left.length === 0) return []
  const { rows } = await sql<{ field: string }>`
    with own as materialized (
      select r.operation_id as id from import_run r
       where ${inProject('r', at)} and r.status = 'undone' and r.operation_id is not null
      union all
      select o.id from operation o join import_run r on r.operation_id = o.reverts_operation_id
       where ${inProject('o', at)} and ${inProject('r', at)} and r.status = 'undone'),
    binned as materialized (
      select r.data from record r
       where ${inProject('r', at)} and r.type = ${type} and r.deleted_at is not null
         and (r.data ?| ${left}::text[] or r.data -> '$text' ?| ${left}::text[])
         and not exists (select from own where own.id = (
               select c.operation_id from record_change c
                where c.record_id = r.id and ${inProject('c', at)} and c.path = ${DELETED}
                order by c.seq desc limit 1)))
    select distinct replace(c.path, '@text.', '') as field from record_change c
     where ${inProject('c', at)} and c.record_type = ${type} and c.path = any (${[...left, ...left.map((field) => `@text.${field}`)]}::text[])
       and c.operation_id not in (select own.id from own)
    union
    select v.path from value_proposal v
     where ${inProject('v', at)} and v.record_type = ${type} and v.path = any (${left}::text[])
       and v.status = 'open'
    union
    select f.field from unnest(${left}::text[]) as f(field)
     where exists (select from binned b
                    where coalesce(b.data -> f.field, 'null') not in ('null'::jsonb, '[]'::jsonb)
                       or coalesce(b.data -> '$text' ? f.field, false))`.execute(tx)
  return left.filter((field) => !rows.some((one) => one.field === field))
}

interface UndoneRun {
  readonly id: string
  readonly type: string
  readonly status: string
  readonly newFields: readonly string[]
}

/**
 * By upload, the columns that came with it and are left empty now that it is undone; nothing of one that has none. Only
 * for who may take them away: for anybody else it is not said that there are any.
 */
export async function emptyColumnsOf(
  tx: ScopedDb,
  { access, at }: Pick<RecordReader, 'access' | 'at'>,
  runs: readonly UndoneRun[],
): Promise<ReadonlyMap<string, EmptyColumns>> {
  const found = new Map<string, EmptyColumns>()
  if (!access.manageRoles) return found
  const undone = runs.filter(({ status, newFields }) => status === 'undone' && newFields.length > 0)
  for (const type of new Set(undone.map((run) => run.type))) {
    const tables = [...access.compiled.tables.values()].filter(
      ({ recordType, edit }) => recordType === type && edit === 'inline',
    )
    const ofType = undone.filter((run) => run.type === type)
    const standing = [...new Set(ofType.flatMap(({ newFields }) => newFields))].filter((field) =>
      tables.some(({ columns }) => columns.some(({ path }) => path === field)),
    )
    const empty = await emptyFields(tx, at, { type, fields: standing })
    for (const { id, newFields } of ofType) {
      const those = newFields.filter((field) => empty.includes(field))
      // they were added to one table; another may show them too
      const table = tables.find(({ columns }) => columns.some(({ path }) => path === those[0]))
      if (table === undefined) continue
      const columns = table.columns.flatMap(({ path, name }) =>
        those.includes(path) ? [{ field: path, label: name }] : [],
      )
      found.set(id, { view: table.id, columns })
    }
  }
  return found
}
