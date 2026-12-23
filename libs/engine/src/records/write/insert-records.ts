/**
 * The rows of new records. Whom a record is opened for is given here and never again; the other two columns that name a
 * party are written by writePartyColumns alone (party-columns.ts).
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { foldKey } from '../model/fold.ts'
import type { NewRecord } from './settled-row.ts'
import { json, rowsAs } from './unnest.ts'
import type { RecordWriter } from './writer.ts'

export async function insertRecords(
  tx: ScopedDb,
  { at, userId, partyId, definitionVersionId }: RecordWriter,
  records: readonly NewRecord[],
): Promise<void> {
  if (records.length === 0) return
  const rows = rowsAs(records, [
    { name: 'id', type: 'uuid', of: ({ id }) => id },
    { name: 'type', type: 'text', of: ({ model }) => model.id },
    { name: 'key', type: 'text', of: ({ key }) => key },
    { name: 'match', type: 'text', of: ({ key }) => foldKey(key) },
    {
      name: 'data',
      type: 'jsonb',
      of: ({ write, numbers }) => json({ ...write.data, ...numbers }),
    },
  ])
  // in the order of the unique index: of two who write the same keys one waits, and neither for the other
  await sql`
    insert into record (id, account_id, project_id, type, key, data, created_party_id, definition_version_id,
                        created_by, updated_by)
    select u.id, ${at.accountId}::uuid, ${at.projectId}::uuid, u.type, u.key, u.data, ${partyId}::uuid,
           ${definitionVersionId}::uuid, ${userId}::uuid, ${userId}::uuid
      from ${rows} order by u.type collate "C", u.match collate "C", u.id`.execute(tx)
}
