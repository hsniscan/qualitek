/**
 * The third part of a write (decision 0019 §4 step 9): the records, and what stands in other rows after them. May be
 * called for one operation more than once, also in later transactions (resumeOperation). Each step is one statement for
 * all records, and rows that two writers may both write are written in one order.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { writePartyColumns } from '../party-columns.ts'
import { insertRecords } from './insert-records.ts'
import { advanceCounters } from './locks.ts'
import { changesOfNew } from './new-changes.ts'
import type { ChangeRow } from './new-changes.ts'
import { newLinks, newTableRows } from './new-parts.ts'
import type { NewLink, NewTableRow } from './new-parts.ts'
import type { OpenedOperation } from './operation.ts'
import type { PreparedRows } from './prepare.ts'
import { restarting } from './restart.ts'
import { json, rowsAs } from './unnest.ts'
import type { RecordWriter } from './writer.ts'

interface Of {
  readonly recordId: string
}

async function insertLinks(
  tx: ScopedDb,
  { at, userId }: RecordWriter,
  links: readonly (NewLink & Of)[],
): Promise<void> {
  if (links.length === 0) return
  const rows = rowsAs(links, [
    { name: 'id', type: 'uuid', of: ({ id }) => id },
    { name: 'from_id', type: 'uuid', of: ({ recordId }) => recordId },
    { name: 'field', type: 'text', of: ({ field }) => field },
    { name: 'to_id', type: 'uuid', of: ({ to }) => to },
    { name: 'position', type: 'int', of: ({ position }) => position },
    {
      name: 'through',
      type: 'jsonb',
      of: ({ data }) => (Object.keys(data).length === 0 ? null : json(data)),
    },
  ])
  await sql`
    insert into record_link (id, account_id, project_id, from_id, field, to_id, position, through, created_by)
    select u.id, ${at.accountId}::uuid, ${at.projectId}::uuid, u.from_id, u.field, u.to_id, u."position", u.through,
           ${userId}::uuid
      from ${rows} order by u.n`.execute(tx)
}

async function insertTableRows(
  tx: ScopedDb,
  { at, userId }: RecordWriter,
  added: readonly (NewTableRow & Of)[],
): Promise<void> {
  if (added.length === 0) return
  const rows = rowsAs(added, [
    { name: 'id', type: 'uuid', of: ({ id }) => id },
    { name: 'record_id', type: 'uuid', of: ({ recordId }) => recordId },
    { name: 'field', type: 'text', of: ({ field }) => field },
    { name: 'row_key', type: 'text', of: ({ rowKey }) => rowKey },
    { name: 'position', type: 'int', of: ({ position }) => position },
    { name: 'data', type: 'jsonb', of: ({ data }) => json(data) },
  ])
  await sql`
    insert into record_row (id, account_id, project_id, record_id, field, row_key, position, data, created_by)
    select u.id, ${at.accountId}::uuid, ${at.projectId}::uuid, u.record_id, u.field, u.row_key, u."position", u.data,
           ${userId}::uuid
      from ${rows} order by u.n`.execute(tx)
}

/** Last of all: the database asks each of them for the rows it names. In their order, which gives them their number. */
async function insertChanges(
  tx: ScopedDb,
  { at, userId }: RecordWriter,
  operationId: string,
  changes: readonly ChangeRow[],
): Promise<void> {
  const rows = rowsAs(changes, [
    { name: 'record_id', type: 'uuid', of: ({ recordId }) => recordId },
    { name: 'record_type', type: 'text', of: ({ type }) => type },
    { name: 'path', type: 'text', of: ({ path }) => path },
    { name: 'item', type: 'text', of: ({ item }) => item },
    { name: 'link_id', type: 'uuid', of: ({ linkId }) => linkId },
    { name: 'old_value', type: 'jsonb', of: ({ oldValue }) => json(oldValue) },
    { name: 'new_value', type: 'jsonb', of: ({ newValue }) => json(newValue) },
    { name: 'by_engine', type: 'boolean', of: ({ byEngine }) => byEngine },
  ])
  await sql`
    insert into record_change (account_id, project_id, operation_id, record_id, record_type, path, item, link_id,
                               old_value, new_value, by_engine, created_by)
    select ${at.accountId}::uuid, ${at.projectId}::uuid, ${operationId}::uuid, u.record_id, u.record_type, u.path,
           u.item, u.link_id, u.old_value, u.new_value, u.by_engine, ${userId}::uuid
      from ${rows} order by u.n`.execute(tx)
}

/** The ids of what was written, in the order of the request. */
export function writeRows(
  tx: ScopedDb,
  writer: RecordWriter,
  operation: OpenedOperation,
  { records, counters }: PreparedRows,
): Promise<readonly string[]> {
  if (!operation.isOf(tx)) throw new Error('records: an operation of another transaction')
  if (records.length === 0) return Promise.resolve([])
  const ids = records.map(({ id }) => id)
  const parts = records.map((record) => ({
    record,
    links: newLinks(record).map((link) => ({ ...link, recordId: record.id })),
    rows: newTableRows(record).map((row) => ({ ...row, recordId: record.id })),
  }))
  return restarting(async () => {
    await advanceCounters(tx, writer, counters)
    await insertRecords(tx, writer, records)
    await insertLinks(
      tx,
      writer,
      parts.flatMap(({ links }) => links),
    )
    await insertTableRows(
      tx,
      writer,
      parts.flatMap(({ rows }) => rows),
    )
    await writePartyColumns(tx, writer.at, writer.access.compiled, ids)
    const changes = parts.flatMap(({ record, links, rows }) => changesOfNew(record, links, rows))
    await insertChanges(tx, writer, operation.id, changes)
    await sql`
      update operation set record_count = record_count + ${ids.length}
       where id = ${operation.id}::uuid and project_id = ${writer.at.projectId}::uuid`.execute(tx)
    return ids
  })
}
