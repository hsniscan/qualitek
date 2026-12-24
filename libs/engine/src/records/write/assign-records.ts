/**
 * Work that is given to a party or taken back (decision 0019 §9). It is no property of the record: its version stays.
 * An ended row keeps who ended it; work that is given once more is a row of its own.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import { rowsAs } from './unnest.ts'
import type { RecordWriter } from './writer.ts'

export interface Assignment {
  /** Of the row of record_assignment. */
  readonly id: string
  readonly recordId: string
  /** That of the record. */
  readonly type: string
  readonly partyId: string
}

export interface AssignmentPlan {
  readonly ended: readonly Assignment[]
  readonly given: readonly Assignment[]
}
export const NO_ASSIGNMENTS: AssignmentPlan = { ended: [], given: [] }

export async function writeAssignments(
  tx: ScopedDb,
  { at, userId }: RecordWriter,
  { ended, given }: AssignmentPlan,
): Promise<void> {
  if (ended.length > 0)
    await sql`
      update record_assignment a set deleted_at = now(), deleted_by = ${userId}::uuid
       where a.id = any (${ended.map(({ id }) => id)}::uuid[]) and ${inProject('a', at)}`.execute(
      tx,
    )
  if (given.length === 0) return
  const rows = rowsAs(given, [
    { name: 'id', type: 'uuid', of: ({ id }) => id },
    { name: 'record_id', type: 'uuid', of: ({ recordId }) => recordId },
    { name: 'party_id', type: 'uuid', of: ({ partyId }) => partyId },
  ])
  await sql`
    insert into record_assignment (id, account_id, project_id, record_id, party_id, created_by)
    select u.id, ${at.accountId}::uuid, ${at.projectId}::uuid, u.record_id, u.party_id, ${userId}::uuid
      from ${rows} order by u.record_id, u.party_id`.execute(tx)
}
