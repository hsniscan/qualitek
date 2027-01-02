/**
 * Undoing an upload part by part, from its last to its first (decision 0034 §2): each part is a transaction of its own,
 * and its row says that it is undone. That the upload is undone only its status says, never that there is an operation
 * that has undone something of it. What somebody has worked on since stays, whoever they are.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { CREATED } from '../../access/marks-of-change.ts'
import { mayReplace } from '../../access/replace.ts'
import { inProject } from '../../access/sql-parts.ts'
import { IMPORT_LIMITS } from '../model/import-limits.ts'
import { proposalsOfRun, withdrawOfRun } from '../proposals/close.ts'
import { isWork, leftByUndone, rowPlace } from '../undo/since.ts'
import { mayUndoChanges, undoChanges } from '../undo/undo-operation.ts'
import type { SkippedRecord, ToUndo } from '../undo/undo-operation.ts'
import { openOperation, resumeOperation } from '../write/operation.ts'
import type { OpenedOperation } from '../write/operation.ts'
import { restarting } from '../write/restart.ts'
import { clockIn } from '../write/write-records.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { UndoCheckRequest, UndoCheckResponse, UndoRequest, UndoResponse } from './contract.ts'
import { askedOfRun, findRun, mayUndoRun, moveRun, seesRun, takeRun, undoneView } from './run.ts'
import type { StoredRun } from './run.ts'
import { undoneBinds } from './undone-binds.ts'

type Refused = 'person_changed' | 'not_found' | 'forbidden' | 'already_undone'

export type UndoChecked =
  | { readonly outcome: 'checked'; readonly response: UndoCheckResponse }
  | { readonly outcome: Refused }
export type PartUndone =
  | { readonly outcome: 'undone'; readonly response: UndoResponse }
  | { readonly outcome: Refused | 'chunk_out_of_order' | 'time_zone_unknown' }

/**
 * Values that wait, closed with one part: as many as a part may have asked for, so that none is left at the last one.
 */
const CLOSED_AT_ONCE = IMPORT_LIMITS.chunk.values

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
interface Operations extends Pick<ToUndo, 'own' | 'undone'> {
  /** The one the next part goes into when the same person goes on. */
  readonly last: { readonly id: string; readonly part: number } | null
}
async function operationsOf(
  tx: ScopedDb,
  { at }: RecordWriter,
  { id }: StoredRun,
  operationId: string,
): Promise<Operations> {
  const { rows } = await sql<{ id: string; part: number }>`
    select o.id, o.revert_part as part from operation o
     where o.reverts_operation_id = ${operationId}::uuid and ${inProject('o', at)} order by o.revert_part`.execute(
    tx,
  )
  // before the records are locked: one that is undone meanwhile still counts as work, and the record stays
  const { rows: undone } = await sql<{ id: string }>`
    select r.operation_id as id from import_run r
     where ${inProject('r', at)} and r.status = 'undone' and r.operation_id is not null
       and r.id <> ${id}::uuid`.execute(tx)
  const uploads = undone.map((one) => one.id)
  const { rows: by } =
    uploads.length === 0
      ? { rows: [] }
      : await sql<{ id: string }>`
          select o.id from operation o
           where o.reverts_operation_id = any (${uploads}::uuid[]) and ${inProject('o', at)}`.execute(
          tx,
        )
  return {
    own: [operationId, ...rows.map((one) => one.id)],
    undone: [...uploads, ...by.map((one) => one.id)],
    last: rows.at(-1) ?? null,
  }
}

/** Null: the part wrote nothing. */
function toUndo(
  run: StoredRun,
  one: StoredPart,
  { own, undone }: Pick<Operations, 'own' | 'undone'>,
): ToUndo | null {
  const { records, first, last } = one
  if (run.operationId === null || first === null || last === null) return null
  const part = { records, first: Number(first), last: Number(last) }
  return { operationId: run.operationId, actorId: run.by, part, own, undone }
}

/** Of these records those somebody else than the upload has changed, and that stand in no later part of it. */
async function askedHere(
  tx: ScopedDb,
  { at }: RecordWriter,
  run: StoredRun,
  { one: { part, records }, own }: { readonly one: StoredPart; readonly own: readonly string[] },
): Promise<readonly string[]> {
  const { rows } = await sql<{ id: string }>`
    select distinct s.record_id as id from record_change s
     where s.record_id = any (${records}::uuid[]) and ${inProject('s', at)}
       and s.operation_id <> all (${own}::uuid[]) and ${isWork('s')}`.execute(tx)
  if (rows.length === 0) return []
  // once for all of them: asked of each change it would read every later part again
  const { rows: later } = await sql<{ id: string }>`
    select distinct r.id from import_chunk b cross join lateral unnest(b.record_ids) as r(id)
     where b.run_id = ${run.id}::uuid and ${inProject('b', at)} and b.part > ${part} and b.undone_at is null
       and r.id = any (${rows.map(({ id }) => id)}::uuid[])`.execute(tx)
  const isLater = new Set(later.map(({ id }) => id))
  return rows.flatMap(({ id }) => (isLater.has(id) ? [] : [id]))
}

/**
 * With the texts that were linked at once on these records and taken back (undone-binds.ts). The rights need them not:
 * they count whatever somebody else did, undone or not.
 */
async function withBinds<T extends Pick<Operations, 'undone'>>(
  tx: ScopedDb,
  writer: RecordWriter,
  records: readonly string[],
  operations: T,
): Promise<T> {
  const binds = await undoneBinds(tx, writer, records)
  return { ...operations, undone: [...operations.undone, ...binds] }
}

/** A place of a record: when the upload first wrote it, and when others last did. */
interface PlaceTimes {
  readonly record: string
  readonly type: string
  readonly path: string
  readonly item: string | null
  readonly linkId: string | null
  readonly first: string | null
  /** The upload has put a value there. */
  readonly isFilled: boolean | null
  /** By hand, or by an upload or a linking of texts that is not undone. */
  readonly work: string | null
  readonly undone: string | null
}

/**
 * Records of the part somebody has changed since the upload wrote them: of one it opened anything, of the others a
 * place it wrote. One that stands in a later part as well is counted there. It says what the undoing will leave, so it
 * asks as since.ts and `untilNow` do.
 */
async function countChangedSince(
  tx: ScopedDb,
  writer: RecordWriter,
  run: StoredRun,
  { one, operations }: { readonly one: StoredPart; readonly operations: Operations },
): Promise<number> {
  const { own } = operations
  const ids = await askedHere(tx, writer, run, { one, own })
  if (ids.length === 0) return 0
  const { undone } = await withBinds(tx, writer, ids, operations)
  const { rows } = await sql<PlaceTimes>`
    select c.record_id as record, c.record_type as type, c.path, c.item, c.link_id as "linkId",
           min(c.seq) filter (where c.operation_id = ${run.operationId}::uuid)::text as first,
           bool_or(c.new_value is not null) filter (where c.operation_id = ${run.operationId}::uuid) as "isFilled",
           max(c.seq) filter (where c.operation_id <> all (${[...own, ...undone]}::uuid[]))::text as work,
           max(c.seq) filter (where c.operation_id = any (${undone}::uuid[]))::text as undone
      from record_change c
     where c.record_id = any (${ids}::uuid[]) and ${inProject('c', writer.at)} and ${isWork('c')}
     group by c.record_id, c.record_type, c.path, c.item, c.link_id`.execute(tx)
  const openedAt = new Map(
    rows.flatMap(({ record, path, first }) =>
      path === CREATED && first !== null ? [[record, Number(first)] as const] : [],
    ),
  )
  const places = rows.flatMap((row) => {
    const from = openedAt.get(row.record) ?? (row.first === null ? null : Number(row.first))
    return from === null ? [] : [{ ...row, from }]
  })
  if (places.length === 0) return 0
  const left = await leftByUndone(tx, writer, {
    ...{ undone, ids },
    after: places.reduce((least, { from }) => Math.min(least, from), Infinity),
  })
  const isClosed = ({ record, type, path, isFilled }: PlaceTimes): boolean =>
    !openedAt.has(record) &&
    isFilled === true &&
    !path.startsWith('@') &&
    !mayReplace(writer.access, type, path)
  const staying = places.filter(
    (place) =>
      Number(place.work ?? 0) > place.from ||
      (left.get(rowPlace(place))?.seq ?? 0) > place.from ||
      (Number(place.undone ?? 0) > place.from && isClosed(place)),
  )
  return new Set(staying.map(({ record }) => record)).size
}

/** How many values that waited before the upload took back. */
async function closedBy(tx: ScopedDb, writer: RecordWriter, id: string): Promise<number> {
  const asked = await askedOfRun(tx, writer, id)
  return (asked?.withdrawn ?? 0) + (asked?.replaced ?? 0)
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
  const proposals = await proposalsOfRun(tx, writer, id, await closedBy(tx, writer, id))
  const asked = proposals === null ? {} : { proposals }
  if (run.operationId === null)
    return { outcome: 'checked', response: { ok: true, next: null, changedSince: 0, ...asked } }
  const operations = await operationsOf(tx, writer, run, run.operationId)
  const parts = await partsBefore(tx, writer, id, { before, limit: CHECKED_AT_ONCE })
  let changedSince = 0
  for (const one of parts) {
    const what = toUndo(run, one, operations)
    if (what !== null && !(await mayUndoChanges(tx, writer, what)))
      return { outcome: 'checked', response: { ok: false, next: null, changedSince: 0 } }
    changedSince += await countChangedSince(tx, writer, run, { one, operations })
  }
  const next = parts.length < CHECKED_AT_ONCE ? null : (parts.at(-1)?.part ?? null)
  return { outcome: 'checked', response: { ok: true, next, changedSince, ...asked } }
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
  operations: Pick<Operations, 'own' | 'undone'>,
): Promise<boolean> {
  const [next] = await partsBefore(tx, writer, run.id, { before: null, limit: 1 })
  const what = next === undefined ? null : toUndo(run, next, operations)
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
    run.operationId === null
      ? null
      : await withBinds(
          ...([tx, writer, one.records] as const),
          await operationsOf(tx, writer, run, run.operationId),
        )
  const what = operations === null ? null : toUndo(run, one, operations)
  if (what === null || operations === null) {
    const may =
      run.status === 'undoing' ||
      (await mayBegin(tx, writer, run, operations ?? { own: [], undone: [] }))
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
      const asked = await proposalsOfRun(tx, writer, id, await closedBy(tx, writer, id))
      const response = {
        ...{ part, replayed, reverted, skipped, partiesLeft },
        ...(asked === null ? {} : { accepted: asked.accepted }),
      }
      const view = await undoneView(tx, writer, now)
      return { outcome: 'undone', response: { ...response, run: view } }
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
    // after the records. What is left for the next parts waits no longer either: `undoing` says so (stillAsked)
    let closed: number
    do closed = await withdrawOfRun(tx, writer, id, CLOSED_AT_ONCE)
    while (now?.nextUndo === null && closed === CLOSED_AT_ONCE)
    const steps = [
      ...(run.status === 'undoing' ? [] : (['undoing'] as const)),
      ...(now?.nextUndo === null ? (['undone'] as const) : []),
    ]
    await moveRun(tx, at, run, steps)
    return answer(false, undone)
  })
}
