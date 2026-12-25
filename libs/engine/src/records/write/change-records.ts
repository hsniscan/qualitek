/**
 * The rows of records that are there (decision 0019 §4 step 9): deleted, changed, brought back, with another key. Each is
 * one statement for all records, or for some thousands of them. `type`, the party they were opened for and who opened them never change.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { sql } from '@qualitek/db/query'
import type { RawBuilder, ScopedDb } from '@qualitek/db/query'
import { both, inProject, isLive } from '../../access/sql-parts.ts'
import { foldKey } from '../model/fold.ts'
import type { RevivedRecord } from './prepare.ts'
import type { Rekeyed } from './rekey.ts'
import type { ErasedRow, UpdatedRow } from './settled-row.ts'
import { byId, inPieces, rowsAs } from './unnest.ts'
import type { RecordWriter } from './writer.ts'

/** What every write leaves on the record. */
const touched = ({ userId, definitionVersionId }: RecordWriter): RawBuilder<unknown> =>
  sql`version = r.version + 1, updated_at = now(), updated_by = ${userId}::uuid,
      definition_version_id = ${definitionVersionId}::uuid`

/** The records and all their links. Before anything else: their keys are free then. */
export async function deleteRecords(
  tx: ScopedDb,
  writer: RecordWriter,
  rows: readonly ErasedRow[],
): Promise<void> {
  if (rows.length === 0) return
  const ids = rows.map(({ id }) => id)
  const { at, userId } = writer
  await sql`
    update record r set deleted_at = now(), deleted_by = ${userId}::uuid, ${touched(writer)}
     where r.id = any (${ids}::uuid[]) and ${inProject('r', at)}`.execute(tx)
  await sql`
    update record_link l set deleted_at = now(), deleted_by = ${userId}::uuid
     where l.from_id = any (${ids}::uuid[]) and ${both(inProject('l', at), isLive('l'))}`.execute(
    tx,
  )
}

/** Keys that somebody else in the write gets give way first: the index is asked row by row. */
export async function parkKeys(
  tx: ScopedDb,
  { at }: RecordWriter,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0) return
  await sql`
    update record r set key = '~' || r.id::text
     where r.id = any (${ids}::uuid[]) and ${inProject('r', at)}`.execute(tx)
}

type Entry = readonly [string, JsonValue | null]

/** What is written into the row of a record: the new values, and the names that go. */
function patchOf({ write }: UpdatedRow): JsonObject {
  const entries: readonly Entry[] = Object.entries(write.data)
  return {
    written: Object.fromEntries(
      entries.filter((entry): entry is [string, JsonValue] => entry[1] !== null),
    ),
    gone: entries.filter(([, value]) => value === null).map(([name]) => name),
  }
}

/** Records in one statement: with ten thousand of them, each of twenty new values, it took two seconds. */
const UPDATED_AT_ONCE = 2_500

/**
 * Keys of `data` that are not named stay, also those of a field the definition no longer has. The rows find what is
 * theirs in one value (`byId`), so that there is no join the database could begin at the wrong end.
 */
export async function updateRecords(
  tx: ScopedDb,
  writer: RecordWriter,
  rows: readonly UpdatedRow[],
): Promise<void> {
  for (const some of inPieces(rows, UPDATED_AT_ONCE)) {
    const patches = byId(some, patchOf)
    const patch = sql`(${patches}::jsonb -> r.id::text)`
    await sql`
      update record r
         set data = (r.data || (${patch} -> 'written'))
                    - array(select jsonb_array_elements_text(${patch} -> 'gone')), ${touched(writer)}
       where r.id = any (${some.map(({ id }) => id)}::uuid[]) and ${inProject('r', writer.at)}`.execute(
      tx,
    )
  }
}

/**
 * Rows are written in the order of the unique index: of two who write the same keys one waits, and never each for the
 * other. The statement names each row by its place in the table (`ctid`), which nobody else can change: the records are
 * locked. With every other way to the rows switched off the database goes through the list as it stands.
 */
async function inOrder(tx: ScopedDb, write: () => Promise<unknown>): Promise<void> {
  const ways = ['hashjoin', 'mergejoin', 'seqscan', 'indexscan', 'bitmapscan']
  const set = (how: 'on' | 'off'): Promise<unknown> =>
    sql`select ${sql.join(ways.map((way) => sql`set_config(${`enable_${way}`}, ${how}, true)`))}`.execute(
      tx,
    )
  await set('off')
  await write()
  await set('on')
}

interface KeyRow {
  readonly id: string
  readonly type: string
  readonly key: string
}

/** The rows in the order of `record_key_match_live`, each with its place; `offset 0` keeps them in it. */
async function byKey(
  tx: ScopedDb,
  { at }: RecordWriter,
  rows: readonly KeyRow[],
): Promise<RawBuilder<unknown>> {
  const found = await sql<{ id: string; place: string }>`
    select r.id, r.ctid::text as place from record r
     where r.id = any (${rows.map(({ id }) => id)}::uuid[]) and ${inProject('r', at)}`.execute(tx)
  const places = new Map(found.rows.map(({ id, place }) => [id, place]))
  const asked = rowsAs(rows, [
    { name: 'place', type: 'tid', of: ({ id }) => places.get(id) },
    { name: 'type', type: 'text', of: ({ type }) => type },
    { name: 'key', type: 'text', of: ({ key }) => key },
    { name: 'match', type: 'text', of: ({ key }) => foldKey(key) },
  ])
  return sql`(select u.key, u.place from ${asked}
               order by u.type collate "C", u.match collate "C" offset 0) k`
}

/**
 * The keys, and the old one of every record in record_key_history. Of a record that only hangs on another one nothing
 * else changes: nobody has edited it (decision 0019 §3).
 */
export async function writeKeys(
  tx: ScopedDb,
  writer: RecordWriter,
  operationId: string,
  { rekeyed, restored }: { rekeyed: readonly Rekeyed[]; restored: readonly RevivedRecord[] },
): Promise<void> {
  const { at, userId } = writer
  const old = [
    ...rekeyed.map(({ id, oldKey }) => ({ id, oldKey })),
    ...restored.flatMap(({ id, key, now }) => (key === now.key ? [] : [{ id, oldKey: now.key }])),
  ]
  if (old.length > 0) {
    const rows = rowsAs(old, [
      { name: 'id', type: 'uuid', of: ({ id }) => id },
      { name: 'old_key', type: 'text', of: ({ oldKey }) => oldKey },
    ])
    await sql`
      insert into record_key_history (account_id, project_id, record_id, old_key, operation_id, created_by)
      select ${at.accountId}::uuid, ${at.projectId}::uuid, u.id, u.old_key, ${operationId}::uuid, ${userId}::uuid
        from ${rows} order by u.n`.execute(tx)
  }
  if (rekeyed.length === 0) return
  const asked = await byKey(tx, writer, rekeyed)
  await inOrder(tx, () =>
    sql`
      update record r set key = k.key from ${asked}
       where r.ctid = k.place and ${inProject('r', at)}`.execute(tx),
  )
}

/** From the bin, each with its key of today, and the links that ended with it. */
export async function reviveRecords(
  tx: ScopedDb,
  writer: RecordWriter,
  rows: readonly RevivedRecord[],
): Promise<void> {
  if (rows.length === 0) return
  const { at } = writer
  const keys = rows.map(({ id, model, key }) => ({ id, type: model.id, key }))
  const asked = await byKey(tx, writer, keys)
  await inOrder(tx, () =>
    sql`
      update record r set deleted_at = null, deleted_by = null, key = k.key, ${touched(writer)}
        from ${asked} where r.ctid = k.place and ${inProject('r', at)}`.execute(tx),
  )
  const links = rows.flatMap((row) => row.links.map(({ id }) => id))
  if (links.length === 0) return
  await sql`
    update record_link l set deleted_at = null, deleted_by = null
     where l.id = any (${links}::uuid[]) and ${inProject('l', at)}`.execute(tx)
}
