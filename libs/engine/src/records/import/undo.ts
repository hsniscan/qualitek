/**
 * Undoing an upload part by part, from its last to its first (decision 0034 §2): each part is a transaction of its own,
 * and its row says that it is undone. That the upload is undone only its status says, never that there is an operation
 * that has undone something of it. What somebody has worked on since stays, whoever they are.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import { IMPORT_LIMITS } from '../model/import-limits.ts'
import { mayUndoChanges, undoChanges } from '../undo/undo-operation.ts'
import type { SkippedRecord, ToUndo } from '../undo/undo-operation.ts'
import { openOperation, resumeOperation } from '../write/operation.ts'
import type { OpenedOperation } from '../write/operation.ts'
import { restarting } from '../write/restart.ts'
import { clockIn } from '../write/write-records.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { UndoCheckRequest, UndoCheckResponse, UndoRequest, UndoResponse } from './contract.ts'
import { findRun, mayUndoRun, moveRun, seesRun, takeRun, viewOfRun } from './run.ts'
import type { StoredRun } from './run.ts'

type Refused = 'person_changed' | 'not_found' | 'forbidden' | 'already_undone'

export type UndoChecked =
  | { readonly outcome: 'checked'; readonly response: UndoCheckResponse }
  | { readonly outcome: Refused }
export type PartUndone =
  | { readonly outcome: 'undone'; readonly response: UndoResponse }
  | { readonly outcome: Refused | 'chunk_out_of_order' | 'time_zone_unknown' }

/** Parts one request asks for the rights to: 1,200 records at most. */
const CHECKED_AT_ONCE = 3

interface StoredPart {
  readonly part: number
  readonly records: readonly string[]
  /** Null: it wrote nothing. */
  readonly first: string | null
  readonly last: string | null
  readonly undoneBy: string | null
  readonly undoReply: Pick<UndoResponse, 'reverted' | 'skipped'> | null
}

const PART = sql`c.part, c.record_ids as records, c.first_seq::text as first, c.last_seq::text as last,
  c.undone_by as "undoneBy", c.undo_reply as "undoReply"`

async function partOf(
  tx: ScopedDb,
  { at }: RecordWriter,
  runId: string,
  part: number,
): Promise<StoredPart | null> {
  const { rows } = await sql<StoredPart>`
    select ${PART} from import_chunk c
     where c.run_id = ${runId}::uuid and c.part = ${part} and ${inProject('c', at)}`.execute(tx)
  return rows[0] ?? null
}

/** Those that are not undone and wrote something, the last one first. */
async function partsBefore(
  tx: ScopedDb,
  { at }: RecordWriter,
  runId: string,
  { before, limit }: { readonly before: number | null; readonly limit: number },
): Promise<readonly StoredPart[]> {
  const { rows } = await sql<StoredPart>`
    select ${PART} from import_chunk c
     where c.run_id = ${runId}::uuid and ${inProject('c', at)} and c.undone_at is null and c.first_seq is not null
       and (${before}::int is null or c.part < ${before}::int)
     order by c.part desc limit ${limit}`.execute(tx)
  return rows
}

/** The operation of the upload and those that have undone parts of it, the last one at the end. */
interface Operations {
  readonly own: readonly string[]
  /** The one the next part goes into when the same person goes on. */
  readonly last: { readonly id: string; readonly part: number } | null
}
async function operationsOf(
  tx: ScopedDb,
  { at }: RecordWriter,
  operationId: string,
): Promise<Operations> {
  const { rows } = await sql<{ id: string; part: number }>`
    select o.id, o.revert_part as part from operation o
     where o.reverts_operation_id = ${operationId}::uuid and ${inProject('o', at)} order by o.revert_part`.execute(
    tx,
  )
  return { own: [operationId, ...rows.map(({ id }) => id)], last: rows.at(-1) ?? null }
}

/** Null: the part wrote nothing. */
function toUndo(run: StoredRun, one: StoredPart, own: readonly string[]): ToUndo | null {
  const { records, first, last } = one
  if (run.operationId === null || first === null || last === null) return null
  const part = { records, first: Number(first), last: Number(last) }
  return { operationId: run.operationId, actorId: run.by, part, own }
}

/**
 * Records of the part somebody has changed since the upload wrote them: of one it opened anything, of the others a
 * place it wrote. One that stands in a later part as well is counted there.
 */
async function countChangedSince(
  tx: ScopedDb,
  { at }: RecordWriter,
  run: StoredRun,
  { part, records, own }: StoredPart & { readonly own: readonly string[] },
): Promise<number> {
  const { rows } = await sql<{ count: number }>`
    select count(distinct s.record_id)::int as count from record_change s
     where s.record_id = any (${records}::uuid[]) and ${inProject('s', at)} and s.operation_id <> all (${own}::uuid[])
       and not exists (
             select 1 from import_chunk b
              where b.run_id = ${run.id}::uuid and ${inProject('b', at)} and b.part > ${part}
                and b.undone_at is null and s.record_id = any (b.record_ids))
       and exists (
             select 1 from record_change c
              where c.record_id = s.record_id and ${inProject('c', at)} and c.operation_id = ${run.operationId}::uuid
                and c.seq < s.seq
                and (c.path = '@created' or (s.path = c.path and s.item is not distinct from c.item
                     and s.link_id is not distinct from c.link_id)))`.execute(tx)
  return rows[0]?.count ?? 0
}

/** Asks for the rights to a few parts, from the end; with the first "no" the undoing does not begin. Writes nothing. */
export async function checkUndoRun(
  tx: ScopedDb,
  writer: RecordWriter,
  { id, person, before }: UndoCheckRequest & { readonly id: string },
): Promise<UndoChecked> {
  if (person !== writer.userId) return { outcome: 'person_changed' }
  const run = await findRun(tx, writer.at, id)
  if (run === null || !(await seesRun(tx, writer, run))) return { outcome: 'not_found' }
  if (!mayUndoRun(writer, run)) return { outcome: 'forbidden' }
  if (run.status === 'undone') return { outcome: 'already_undone' }
  if (run.operationId === null)
    return { outcome: 'checked', response: { ok: true, next: null, changedSince: 0 } }
  const { own } = await operationsOf(tx, writer, run.operationId)
  const parts = await partsBefore(tx, writer, id, { before, limit: CHECKED_AT_ONCE })
  let changedSince = 0
  for (const one of parts) {
    const what = toUndo(run, one, own)
    if (what !== null && !(await mayUndoChanges(tx, writer, what)))
      return { outcome: 'checked', response: { ok: false, next: null, changedSince: 0 } }
    changedSince += await countChangedSince(tx, writer, run, { ...one, own })
  }
  const next = parts.length < CHECKED_AT_ONCE ? null : (parts.at(-1)?.part ?? null)
  return { outcome: 'checked', response: { ok: true, next, changedSince } }
}

/** Goes on with the operation of the same person; of anybody else, or by another version, there is a new one. */
async function operationToUndoIn(
  tx: ScopedDb,
  writer: RecordWriter,
  operationId: string,
  { last }: Operations,
): Promise<() => Promise<OpenedOperation>> {
  const resumed = last === null ? null : await resumeOperation(tx, writer, last.id, 'revert')
  if (resumed?.ok === true) return () => Promise.resolve(resumed.operation)
  const revertPart = last === null ? 0 : last.part + 1
  return () =>
    openOperation(tx, writer, {
      ...{ kind: 'revert', requestId: null, reverts: operationId, revertPart },
    })
}

async function writeUndone(
  tx: ScopedDb,
  { at, userId }: RecordWriter,
  { run, part }: { readonly run: StoredRun; readonly part: number },
  reply: Pick<UndoResponse, 'reverted' | 'skipped'>,
): Promise<void> {
  await sql`
    update import_chunk c set undone_at = clock_timestamp(), undone_by = ${userId}::uuid,
           undo_reply = ${JSON.stringify(reply)}::jsonb
     where c.run_id = ${run.id}::uuid and c.part = ${part} and ${inProject('c', at)}`.execute(tx)
}

/** What a part that wrote nothing cannot say: whether the person may undo the last one that did. */
async function mayBegin(
  tx: ScopedDb,
  writer: RecordWriter,
  run: StoredRun,
  own: readonly string[],
): Promise<boolean> {
  const [next] = await partsBefore(tx, writer, run.id, { before: null, limit: 1 })
  const what = next === undefined ? null : toUndo(run, next, own)
  return what === null || mayUndoChanges(tx, writer, what)
}

async function undoPart(
  tx: ScopedDb,
  writer: RecordWriter,
  run: StoredRun,
  one: StoredPart,
): Promise<
  | { readonly reverted: number; readonly skipped: readonly SkippedRecord[] }
  | 'forbidden'
  | 'time_zone_unknown'
> {
  const operations =
    run.operationId === null ? null : await operationsOf(tx, writer, run.operationId)
  const what = operations === null ? null : toUndo(run, one, operations.own)
  if (what === null || operations === null) {
    const may = run.status === 'undoing' || (await mayBegin(tx, writer, run, operations?.own ?? []))
    return may ? { reverted: 0, skipped: [] } : 'forbidden'
  }
  const { rows } = await sql<{ zone: string }>`
    select p.timezone as zone from project p where p.id = ${writer.at.projectId}::uuid`.execute(tx)
  const clock = clockIn(rows[0]?.zone ?? '')
  if (clock === null) return 'time_zone_unknown'
  // before any record, as whoever writes a part does it
  const open = await operationToUndoIn(tx, writer, what.operationId, operations)
  const undone = await undoChanges(tx, writer, what, { clock, open })
  // of a part there is no other answer
  if (undone.outcome !== 'reverted') return 'forbidden'
  return { reverted: undone.records, skipped: undone.skipped }
}

/**
 * The companies the upload opened are closed with it, those that nothing uses, and only by whoever may manage companies
 * (0046_party_close.sql, which asks for that right). How many stay open for want of it.
 */
async function closeParties(
  tx: ScopedDb,
  { userId }: RecordWriter,
  { id, status }: StoredRun,
): Promise<number> {
  if (status !== 'undone') return 0
  const { rows } = await sql<{ left: number }>`
    select app_import_parties_close(${id}::uuid, ${userId}::uuid) as "left"`.execute(tx)
  return rows[0]?.left ?? 0
}

/** Undoes the last part that is not undone. Waits a little for the part that is being written (decision 0018 §4). */
export function undoRun(
  tx: ScopedDb,
  writer: RecordWriter,
  { id, person, part }: UndoRequest & { readonly id: string },
): Promise<PartUndone> {
  const { at, userId } = writer
  if (person !== userId) return Promise.resolve({ outcome: 'person_changed' })
  return restarting(async (): Promise<PartUndone> => {
    const run = await takeRun(tx, at, id, { waitMs: IMPORT_LIMITS.undoWaitMs })
    if (run === null) return { outcome: 'not_found' }
    const answer = async (
      replayed: boolean,
      { reverted, skipped }: Pick<UndoResponse, 'reverted' | 'skipped'>,
    ): Promise<PartUndone> => {
      const now = (await findRun(tx, at, id)) ?? run
      const partiesLeft = await closeParties(tx, writer, now)
      const response = { part, replayed, reverted, skipped, partiesLeft }
      return { outcome: 'undone', response: { ...response, run: viewOfRun(writer, now) } }
    }
    // before anything else, an answer that is given again included; who sees none of it is not told that there is one
    if (!mayUndoRun(writer, run))
      return { outcome: (await seesRun(tx, writer, run)) ? 'forbidden' : 'not_found' }
    const one = part === 0 ? null : await partOf(tx, writer, id, part)
    // asked for first: the answer that was lost may be the one that ended it
    if (one?.undoneBy === userId && one.undoReply !== null) return answer(true, one.undoReply)
    if (!(await seesRun(tx, writer, run))) return { outcome: 'not_found' }
    // what stayed names records and fields as the one who undid it sees them
    if (one !== null && one.undoneBy !== null)
      return answer(true, { reverted: one.undoReply?.reverted ?? 0, skipped: [] })
    if (run.lastPart === 0 && part === 0) {
      if (run.status === 'undone') return answer(true, { reverted: 0, skipped: [] })
      await moveRun(tx, at, run, run.status === 'undoing' ? ['undone'] : ['undoing', 'undone'])
      return answer(false, { reverted: 0, skipped: [] })
    }
    if (run.status === 'undone') return { outcome: 'already_undone' }
    if (one === null || part !== run.nextUndo) return { outcome: 'chunk_out_of_order' }

    const undone = await undoPart(tx, writer, run, one)
    if (typeof undone === 'string') return { outcome: undone }
    await writeUndone(tx, writer, { run, part }, undone)
    const now = await findRun(tx, at, id)
    const steps = [
      ...(run.status === 'undoing' ? [] : (['undoing'] as const)),
      ...(now?.nextUndo === null ? (['undone'] as const) : []),
    ]
    await moveRun(tx, at, run, steps)
    return answer(false, undone)
  })
}
