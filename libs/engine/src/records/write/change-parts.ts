/**
 * The links and table rows of records that are changed (decision 0019 §4 step 9): what ends, moves or says something
 * else. Written before the new ones: of a row that belongs to an option there is one at a time. As with the records
 * (change-records.ts) nothing is joined.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import type { UpdatedRow } from './settled-row.ts'
import { byId } from './unnest.ts'
import type { RecordWriter } from './writer.ts'

async function changeLinks(
  tx: ScopedDb,
  { at, userId }: RecordWriter,
  rows: readonly UpdatedRow[],
): Promise<void> {
  const links = rows.flatMap(({ links: { ended, edited } }) => [
    ...ended.map(({ id, position, through }) => ({ id, position, through, over: true })),
    ...edited.map(({ link: { id }, position, through }) => ({
      id,
      position,
      through,
      over: false,
    })),
  ])
  if (links.length === 0) return
  const now = sql`(${byId(links, ({ position, through, over }) => ({ position, through, over }))}::jsonb -> l.id::text)`
  await sql`
    update record_link l
       set position = (${now} ->> 'position')::int, through = nullif(${now} -> 'through', '{}'::jsonb),
           deleted_at = case when (${now} ->> 'over')::boolean then now() end,
           deleted_by = case when (${now} ->> 'over')::boolean then ${userId}::uuid end
     where l.id = any (${links.map(({ id }) => id)}::uuid[]) and ${inProject('l', at)}`.execute(tx)
}

async function changeTableRows(
  tx: ScopedDb,
  { at, userId }: RecordWriter,
  rows: readonly UpdatedRow[],
): Promise<void> {
  const changed = rows.flatMap(({ rows: { ended, edited } }) => [
    ...ended.map(({ id, data }) => ({ id, data, over: true })),
    ...edited.map(({ row: { id }, data }) => ({ id, data, over: false })),
  ])
  if (changed.length === 0) return
  const now = sql`(${byId(changed, ({ data, over }) => ({ data, over }))}::jsonb -> w.id::text)`
  await sql`
    update record_row w
       set data = ${now} -> 'data',
           deleted_at = case when (${now} ->> 'over')::boolean then now() end,
           deleted_by = case when (${now} ->> 'over')::boolean then ${userId}::uuid end
     where w.id = any (${changed.map(({ id }) => id)}::uuid[]) and ${inProject('w', at)}`.execute(
    tx,
  )
}

/** After the others have ended: of a row that belongs to an option there is one at a time. */
async function bringBack(
  tx: ScopedDb,
  { at }: RecordWriter,
  rows: readonly UpdatedRow[],
): Promise<void> {
  const links = rows.flatMap((row) => row.links.back.map(({ id }) => id))
  if (links.length > 0)
    await sql`
      update record_link l set deleted_at = null, deleted_by = null
       where l.id = any (${links}::uuid[]) and ${inProject('l', at)}`.execute(tx)
  const cells = rows.flatMap((row) => row.rows.back.map(({ id }) => id))
  if (cells.length > 0)
    await sql`
      update record_row w set deleted_at = null, deleted_by = null
       where w.id = any (${cells}::uuid[]) and ${inProject('w', at)}`.execute(tx)
}

export async function changeParts(
  tx: ScopedDb,
  writer: RecordWriter,
  rows: readonly UpdatedRow[],
): Promise<void> {
  await changeLinks(tx, writer, rows)
  await changeTableRows(tx, writer, rows)
  await bringBack(tx, writer, rows)
}
