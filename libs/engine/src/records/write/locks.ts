/**
 * What a write locks, always in this order (decision 0019 §4 step 4): its records and those it points to, in the order
 * of their ids, then the counters in that of their names. Nothing is waited for with a connection in the hand: a row
 * that is taken ends the transaction, and the write begins again (project-turn.ts). Only who has a place to wait in the
 * database waits there.
 */
import { RestartScope, rowLocksOf, sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import type { RecordWriter } from './writer.ts'

/** The words of app_lock_records. 'key share' keeps a record from being deleted or renamed, not from being edited. */
export type Strength = 'update' | 'no key update' | 'key share'

export interface LocksAsked {
  /** Record -> how; of two demands on one record the function takes the stronger. */
  readonly records: readonly (readonly [id: string, strength: Strength])[]
  /** Names of sequence_counter. */
  readonly counters: readonly string[]
}

/** Counter -> the next number. */
export type Counters = ReadonlyMap<string, number>

/** For what still waits when the rows are locked: another writer in a unique index. */
const LATER_MS = 500

const setTimeouts = (ms: number): ReturnType<typeof sql> =>
  sql`pg_catalog.set_config('lock_timeout', ${String(Math.max(1, Math.round(ms)))}, true)`

async function lockRecords(
  tx: ScopedDb,
  records: LocksAsked['records'],
  leftMs: number | null,
): Promise<void> {
  const [ids, strengths] = [records.map(([id]) => id), records.map(([, strength]) => strength)]
  const limit = setTimeouts(leftMs ?? LATER_MS)
  try {
    await sql`select ${limit}`.execute(tx)
    if (records.length > 0)
      await sql`
        select app_lock_records(${ids}::uuid[], ${strengths}::text[], ${leftMs !== null})`.execute(
        tx,
      )
  } catch (error) {
    // the limit of a lock is counted for each row anew, so waiting for many may end at that of the statement
    if ((error as { code?: unknown }).code === '57014')
      throw new RestartScope('locked', { cause: error })
    throw error
  }
}

async function lockCounters(
  tx: ScopedDb,
  { at, userId }: RecordWriter,
  names: readonly string[],
  waits: boolean,
): Promise<Counters> {
  if (names.length === 0) return new Map()
  const ask = async (): Promise<Counters> => {
    const { rows } = await sql<{ name: string; next: string }>`
      select c.sequence_key as name, c.next_value::text as next from sequence_counter c
       where ${inProject('c', at)} and c.sequence_key = any (${names}::text[])
       order by c.sequence_key collate "C" for update ${waits ? sql`` : sql`nowait`}`.execute(tx)
    return new Map(rows.map(({ name, next }) => [name, Number(next)]))
  }
  const locked = await ask()
  if (locked.size === names.length) return locked
  // the first number of all; a second writer waits here for the first one and then finds the row
  await sql`
    insert into sequence_counter (account_id, project_id, sequence_key, created_by)
    select ${at.accountId}::uuid, ${at.projectId}::uuid, n.name, ${userId}::uuid
      from unnest(${names}::text[]) n (name) order by n.name collate "C"
        on conflict (project_id, sequence_key) do nothing`.execute(tx)
  return ask()
}

/** What the rows say is read after it, in statements of their own: one that waited still sees the time before. */
export async function lockForWrite(
  tx: ScopedDb,
  writer: RecordWriter,
  { records, counters }: LocksAsked,
): Promise<Counters> {
  const place = rowLocksOf(tx)
  const leftMs = place.leftMs()
  await lockRecords(tx, records, leftMs)
  const next = await lockCounters(tx, writer, [...new Set(counters)], leftMs !== null)
  if (leftMs !== null) await sql`select ${setTimeouts(LATER_MS)}`.execute(tx)
  place.taken()
  return next
}

/** Numbers that were given out; only in the transaction that locked the counters. */
export async function advanceCounters(
  tx: ScopedDb,
  { at }: RecordWriter,
  next: Counters,
): Promise<void> {
  if (next.size === 0) return
  const [names, values] = [[...next.keys()], [...next.values()].map(String)]
  await sql`
    update sequence_counter c set next_value = n.next
      from unnest(${names}::text[], ${values}::bigint[]) n (name, next)
     where ${inProject('c', at)} and c.sequence_key = n.name`.execute(tx)
}
