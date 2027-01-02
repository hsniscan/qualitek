/** Takes back what waits for a yes: whoever closes it is written down with the company they work for that day. */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import type { Condition } from '../../access/sql-parts.ts'
import { restarting } from '../write/restart.ts'
import type { RecordWriter } from '../write/writer.ts'

/**
 * Keeps these rows, in the order of their ids and after every other lock of a write: an upload, its operation, the
 * records, and last of all what waits. One that is taken begins the request again. What they say is read after it, in a
 * statement of its own.
 */
export async function lockProposals(
  tx: ScopedDb,
  { at }: Pick<RecordWriter, 'at'>,
  which: Condition,
): Promise<void> {
  await restarting(() =>
    sql`select v.id from value_proposal v where ${inProject('v', at)} and ${which}
         order by v.id for update nowait`.execute(tx),
  )
}

/** Of these, once they are locked, those that still wait are closed; which. `which` names them as `v`. */
export async function withdrawOpen(
  tx: ScopedDb,
  { at, userId, partyId }: Pick<RecordWriter, 'at' | 'userId' | 'partyId'>,
  which: Condition,
): Promise<readonly string[]> {
  const { rows } = await restarting(() =>
    sql<{ id: string }>`
      update value_proposal v set status = 'withdrawn', decided_by = ${userId}::uuid,
             decided_party_id = ${partyId}::uuid, decided_at = clock_timestamp()
       where ${inProject('v', at)} and v.status = 'open' and ${which} returning v.id`.execute(tx),
  )
  return rows.map(({ id }) => id)
}

/**
 * Closes the first of what an upload still waits for, at most `limit`, and says how many: all of them in one statement
 * would outlast what one may take.
 */
export async function withdrawOfRun(
  tx: ScopedDb,
  writer: Pick<RecordWriter, 'at' | 'userId' | 'partyId'>,
  runId: string,
  limit: number,
): Promise<number> {
  const { rows } = await restarting(() =>
    sql<{ id: string }>`
      select v.id from value_proposal v
       where ${inProject('v', writer.at)} and v.run_id = ${runId}::uuid and v.status = 'open'
       order by v.id limit ${limit} for update nowait`.execute(tx),
  )
  const ids = rows.map(({ id }) => id)
  if (ids.length > 0) await withdrawOpen(tx, writer, sql<boolean>`v.id = any (${ids}::uuid[])`)
  return ids.length
}

export interface ProposalsOfRun {
  /** Still waiting: undoing the upload takes them back. */
  readonly open: number
  /** Written since by the yes of somebody, and not undone: they stay, whatever becomes of the upload. */
  readonly accepted: number
  /** Waited before and was taken back by what the upload brought: undoing it does not bring them back. */
  readonly closed: number
}

/** Null: the upload has asked for nothing, and has taken nothing back. */
export async function proposalsOfRun(
  tx: ScopedDb,
  { at }: Pick<RecordWriter, 'at'>,
  runId: string,
  closed: number,
): Promise<ProposalsOfRun | null> {
  const { rows } = await sql<ProposalsOfRun & { readonly all: number }>`
    select count(*)::int as "all", (count(*) filter (where v.status = 'open'))::int as open,
           (count(*) filter (where v.status = 'accepted' and v.operation_id is not null and not exists (
              select 1 from operation u
               where u.reverts_operation_id = v.operation_id and ${inProject('u', at)})))::int as accepted
      from value_proposal v where v.run_id = ${runId}::uuid and ${inProject('v', at)}`.execute(tx)
  const { all = 0, open = 0, accepted = 0 } = rows[0] ?? {}
  return all + closed === 0 ? null : { open, accepted, closed }
}
