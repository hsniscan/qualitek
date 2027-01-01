/**
 * The third part of a write (decision 0019 §4 step 9): the records, and what stands in other rows after them. May be
 * called for one operation more than once, also in later transactions (resumeOperation). Each step is one statement for
 * all records, and rows that two writers may both write are written in one order.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { writePartyColumns } from '../party-columns.ts'
import { writeAssignments } from './assign-records.ts'
import { changeParts } from './change-parts.ts'
import {
  deleteRecords,
  parkKeys,
  reviveRecords,
  updateRecords,
  writeKeys,
} from './change-records.ts'
import { insertRecords } from './insert-records.ts'
import { advanceCounters } from './locks.ts'
import {
  changesOfAssigned,
  changesOfDeleted,
  changesOfNew,
  changesOfRevived,
  changesOfUpdate,
} from './history.ts'
import type { ChangeRow } from './history.ts'
import { newLinks, newTableRows } from './new-parts.ts'
import type { NewLink, NewTableRow } from './new-parts.ts'
import type { OpenedOperation } from './operation.ts'
import type { PreparedRows } from './prepare.ts'
import { restarting } from './restart.ts'
import { inPieces, json, rowsAs } from './unnest.ts'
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

/** Rows of the history in one statement: a write of ten thousand records has nearly two hundred thousand of them. */
const CHANGES_AT_ONCE = 20_000

/**
 * Last of all: the database asks each of them for the rows it names. In their order, which gives them their number. The
 * operation counts the records it changed; those whose key follows another one are not among them.
 */
async function insertChanges(
  tx: ScopedDb,
  { at, userId }: RecordWriter,
  { id: operationId, records }: { readonly id: string; readonly records: number },
  changes: readonly ChangeRow[],
): Promise<void> {
  for (const some of inPieces(changes, CHANGES_AT_ONCE)) {
    const rows = rowsAs(some, [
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
  await sql`
    update operation set record_count = record_count + ${records}
     where id = ${operationId}::uuid and project_id = ${at.projectId}::uuid`.execute(tx)
}

/**
 * A company is not closed while a live record names it (0047_party_reopen.sql, which asks itself what this operation has
 * brought back). Of every other write the companies were asked for before (factsFor).
 */
async function reopenParties(
  tx: ScopedDb,
  { userId }: RecordWriter,
  { id, kind }: OpenedOperation,
  { restored, updated }: Pick<PreparedRows['rows'], 'restored' | 'updated'>,
): Promise<void> {
  const back = [...restored, ...(kind === 'revert' ? updated : [])].map((row) => row.id)
  if (back.length === 0) return
  await sql`select app_parties_reopen(${id}::uuid, ${back}::uuid[], ${userId}::uuid)`.execute(tx)
}

/** The ids of what was written, in the order of the request. */
export function writeRows(
  tx: ScopedDb,
  writer: RecordWriter,
  operation: OpenedOperation,
  { rows, ids }: PreparedRows,
): Promise<readonly string[]> {
  if (!operation.isOf(tx)) throw new Error('records: an operation of another transaction')
  if (ids.length === 0) return Promise.resolve([])
  const { created, updated, deleted, restored, rekeyed, parked, counters, assignments } = rows
  const parts = created.map((record) => ({
    record,
    links: newLinks(record),
    rows: newTableRows(record),
  }))
  const added = <T extends object>(
    of: (one: { links: readonly NewLink[]; rows: readonly NewTableRow[] }) => readonly T[],
  ): readonly (T & Of)[] => [
    ...parts.flatMap(({ record, ...own }) =>
      of(own).map((one) => ({ ...one, recordId: record.id })),
    ),
    ...updated.flatMap(({ id, links, rows: own }) =>
      of({ links: links.added, rows: own.added }).map((one) => ({ ...one, recordId: id })),
    ),
  ]
  const changes = new Map<string, readonly ChangeRow[]>([
    ...parts.map(
      ({ record, links, rows: own }) => [record.id, changesOfNew(record, links, own)] as const,
    ),
    ...updated.map((row) => [row.id, changesOfUpdate(row)] as const),
    ...deleted.map((row) => [row.id, changesOfDeleted(row)] as const),
    ...restored.map((row) => [row.id, changesOfRevived(row)] as const),
  ])
  return restarting(async () => {
    await advanceCounters(tx, writer, counters)
    // whatever gives a key free comes before whoever gets it (decision 0019 §4 step 9)
    await deleteRecords(tx, writer, deleted)
    await parkKeys(tx, writer, parked)
    await updateRecords(tx, writer, updated)
    await writeKeys(tx, writer, operation.id, { rekeyed, restored })
    await reviveRecords(tx, writer, restored)
    await insertRecords(tx, writer, created)
    await changeParts(tx, writer, updated)
    await insertLinks(
      tx,
      writer,
      added(({ links }) => links),
    )
    await insertTableRows(
      tx,
      writer,
      added(({ rows: own }) => own),
    )
    await writeAssignments(tx, writer, assignments)
    const withData = [...created, ...updated, ...restored].map(({ id }) => id)
    await writePartyColumns(tx, writer.at, writer.access.compiled, withData)
    const history = [
      ...ids.flatMap((id) => changes.get(id) ?? []),
      ...changesOfAssigned(assignments),
    ]
    await insertChanges(tx, writer, { id: operation.id, records: ids.length }, history)
    await reopenParties(tx, writer, operation, { restored, updated })
    return ids
  })
}
