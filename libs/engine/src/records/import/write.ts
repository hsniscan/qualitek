/**
 * One part of an upload (decision 0034 §2): its records, its row and the numbers of the upload in one transaction, so
 * that it is there as a whole or not at all. The records are written by the writer of every other write; what is new
 * here is only which part it is and that it may come again.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { importingAccess } from '../../access/import-rights.ts'
import { inProject } from '../../access/sql-parts.ts'
import { IMPORT_LIMITS } from '../model/import-limits.ts'
import { sizeOf } from '../model/size.ts'
import { propose } from '../proposals/propose.ts'
import { openOperation, resumeOperation } from '../write/operation.ts'
import type { OpenedOperation } from '../write/operation.ts'
import { prepareRows } from '../write/prepare.ts'
import type { PreparedRows } from '../write/prepare.ts'
import type { RowRefused } from '../write/refused.ts'
import type { RequestRow } from '../write/settled-row.ts'
import { clockIn } from '../write/write-records.ts'
import { writeRows } from '../write/write-rows.ts'
import { readStanding } from '../write/standing.ts'
import type { RecordWriter } from '../write/writer.ts'
import { isObject } from '@qualitek/definition/json'
import type { Clock } from '../model/clock.ts'
import { whyNotCleared, withCleared } from './clears.ts'
import type { AskedOfRun, ChunkRequest, ChunkResponse, ImportRow, RefusedRow } from './contract.ts'
import { entryOf, mayOpenType, numbersBrought, typesToOpen } from './entry.ts'
import { askedOfRun, moveRun, takeRun, wholeView } from './run.ts'
import type { StoredRun } from './run.ts'

export interface ChunkAsked extends ChunkRequest {
  readonly runId: string
  readonly part: number
  /** Of the bytes of the request. */
  readonly digest: string
}

export type ChunkWritten =
  | {
      readonly outcome: 'written'
      readonly response: ChunkResponse
      /** For the log and never for the answer. */
      readonly refused: readonly RowRefused[]
      readonly misfits: PreparedRows['misfits']
    }
  | {
      readonly outcome:
        | 'person_changed'
        | 'not_found'
        | 'forbidden'
        | 'not_resumable'
        | 'party_changed'
        | 'definition_changed'
        | 'chunk_taken'
        | 'chunk_out_of_order'
        | 'too_large'
        | 'time_zone_unknown'
    }

type Reply = Omit<ChunkResponse, 'part' | 'replayed' | 'run'>
/** `texts`: how many the part wrote that do not fit their fields; the answer has only the number of the upload. */
type StoredReply = Reply & { readonly texts: number; readonly asked?: AskedOfRun }

const valuesOf = (row: ImportRow): unknown => (row.op === 'create' ? row.values : row.changes)

const clearsOf = (row: ImportRow): readonly string[] =>
  row.op === 'update' ? (row.clears ?? []) : []

function isTooLarge(rows: readonly ImportRow[]): boolean {
  const { records, values } = IMPORT_LIMITS.chunk
  if (rows.length > records) return true
  // one that cannot be counted says so itself, and counts here as the most there may be of it
  const size = (row: ImportRow): number =>
    (sizeOf(valuesOf(row)) ?? values) + Object.keys(row.texts ?? {}).length + clearsOf(row).length
  return rows.reduce((sum, row) => sum + size(row), 0) > values
}

/** What only an upload refuses; null: the writer is asked. */
function refusedHere(
  { id, row, type, op }: ImportRow,
  { run, opens }: { readonly run: StoredRun; readonly opens: ReadonlySet<string> },
): RefusedRow | null {
  // of another type records are only opened (contract §2, rule 1)
  const isTaken = op === 'create' ? opens.has(type) : type === run.type
  return isTaken ? null : { id, row, code: 'no_create', fields: [] }
}

/** The numbers of the program that the file brings, of records of its own type alone (numbersBrought). */
interface Brought {
  readonly type: string
  readonly fields: ReadonlySet<string>
}
const NONE: ReadonlySet<string> = new Set()

/** The one place that gives the writer texts that do not fit their fields (§4a), and says that a file is uploaded (§5). */
function requestOf(
  { id, type, texts = {}, ...row }: ImportRow,
  { brought, proposes }: { readonly brought: Brought; readonly proposes: boolean },
): RequestRow {
  const gives = type === brought.type ? brought.fields : NONE
  const every = { id, type, texts, loads: true, proposes }
  return row.op === 'create'
    ? { op: 'create', ...every, values: row.values, gives }
    : {
        ...{ op: 'update', ...every, version: row.version, changes: row.changes },
        clears: row.clears ?? [],
      }
}

/**
 * The rows with what was deleted in their file as changes (decision 0035 §6), and those that ask for what is not done:
 * of a file that is like any other, at a place that is not emptied, or beside another value for the same place. Whether
 * the record is as it was compared the writer asks, under its lock.
 */
async function emptied(
  tx: ScopedDb,
  writer: RecordWriter,
  run: StoredRun,
  rows: readonly ImportRow[],
  clock: Clock,
): Promise<{ readonly rows: readonly ImportRow[]; readonly refused: readonly RefusedRow[] }> {
  const ids = rows.filter((row) => clearsOf(row).length > 0).map(({ id }) => id)
  if (ids.length === 0) return { rows, refused: [] }
  const model = writer.models.types.get(run.type)
  const standing = await readStanding(tx, writer, {
    ...{ ids: new Map([[run.type, ids]]), links: ids, rows: [] },
  })
  const refused: RefusedRow[] = []
  const good = rows.flatMap((row): readonly ImportRow[] => {
    const clears = clearsOf(row)
    if (row.op !== 'update' || clears.length === 0) return [row]
    const no = (paths: readonly string[]): readonly ImportRow[] => {
      const fields = paths.map((path) => ({ path, code: 'field_read_only' as const }))
      refused.push({ id: row.id, row: row.row, code: 'validation_failed', fields })
      return []
    }
    if (run.fileSource === null || model === undefined) return no(clears)
    const now = standing.get(row.id)
    // it is the writer that says so
    if (now === undefined || now.inBin) return [{ ...row, clears: [] }]
    const wrong = clears.filter(
      (path) => whyNotCleared(writer.access, model, now, path, clock) !== null,
    )
    if (wrong.length > 0) return no(wrong)
    const isNamed = clears.some((path) => Object.hasOwn(row.texts ?? {}, path))
    const changes =
      isObject(row.changes) && !isNamed ? withCleared(model, row.changes, clears) : null
    return changes === null ? no(clears) : [{ ...row, changes }]
  })
  return { rows: good, refused }
}

/** Null: nothing was asked for or taken back in any part. */
function askedWith(before: AskedOfRun | null, now: AskedOfRun): AskedOfRun | null {
  const all = {
    records: (before?.records ?? 0) + now.records,
    proposed: (before?.proposed ?? 0) + now.proposed,
    withdrawn: (before?.withdrawn ?? 0) + now.withdrawn,
    replaced: (before?.replaced ?? 0) + now.replaced,
  }
  return Object.values(all).some((count) => count > 0) ? all : null
}

async function storedReply(
  tx: ScopedDb,
  { at }: RecordWriter,
  { runId, part }: ChunkAsked,
): Promise<{ readonly digest: string; readonly reply: Reply } | null> {
  const { rows } = await sql<{ digest: string; reply: StoredReply }>`
    select c.digest, c.reply from import_chunk c
     where c.run_id = ${runId}::uuid and c.part = ${part} and ${inProject('c', at)}`.execute(tx)
  const [stored] = rows
  if (stored === undefined) return null
  const { written, unchanged, refused, kept, proposed, left, withdrawn, replaced } = stored.reply
  const told = {
    ...(left && { left }),
    ...(withdrawn && { withdrawn }),
    ...(replaced !== undefined && { replaced }),
  }
  const reply = { written, unchanged, refused, kept, proposed, ...told }
  return { digest: stored.digest, reply }
}

/** The first and the last change this transaction wrote: those of its records that are later than the last part. */
async function changesWritten(
  tx: ScopedDb,
  { at }: RecordWriter,
  { runId, operation, ids }: { runId: string; operation: OpenedOperation; ids: readonly string[] },
): Promise<{ readonly first: string | null; readonly last: string | null }> {
  const { rows } = await sql<{ first: string | null; last: string | null }>`
    select min(c.seq)::text as first, max(c.seq)::text as last from record_change c
     where c.operation_id = ${operation.id}::uuid and ${inProject('c', at)} and c.record_id = any (${ids}::uuid[])
       and c.seq > coalesce((select max(b.last_seq) from import_chunk b
                              where b.run_id = ${runId}::uuid and ${inProject('b', at)}), 0)`.execute(
    tx,
  )
  return rows[0] ?? { first: null, last: null }
}

async function timeZoneOf(tx: ScopedDb, { at }: RecordWriter): Promise<string> {
  const { rows } = await sql<{ zone: string }>`
    select p.timezone as zone from project p where p.id = ${at.projectId}::uuid`.execute(tx)
  return rows[0]?.zone ?? ''
}

export async function writeChunk(
  tx: ScopedDb,
  everything: RecordWriter,
  asked: ChunkAsked,
): Promise<ChunkWritten> {
  const { runId, part, digest, person, planned, rows, last, proposes = false } = asked
  const { at, userId, partyId, definitionVersionId } = everything
  if (person !== userId) return { outcome: 'person_changed' }
  const run = await takeRun(tx, at, runId)
  if (run === null || run.by !== userId) return { outcome: 'not_found' }
  // before a part that came already: whose it is and by which rights is asked every time
  if (everything.access.record(run.type, 'import') === null) return { outcome: 'forbidden' }
  const isBefore = part <= run.lastPart
  if (run.status !== 'writing' && !(isBefore && run.status === 'done'))
    return { outcome: 'not_resumable' }
  if (run.partyId !== partyId) return { outcome: 'party_changed' }
  if (run.versionId !== definitionVersionId) return { outcome: 'definition_changed' }
  if (isBefore) {
    const stored = await storedReply(tx, everything, asked)
    if (stored?.digest !== digest) return { outcome: 'chunk_taken' }
    const view = await wholeView(tx, everything, run)
    const response = { ...stored.reply, part, replayed: true, run: view }
    return { outcome: 'written', response, refused: [], misfits: [] }
  }
  if (part !== run.lastPart + 1) return { outcome: 'chunk_out_of_order' }
  if (isTooLarge(rows)) return { outcome: 'too_large' }
  const clock = clockIn(await timeZoneOf(tx, everything))
  if (clock === null) return { outcome: 'time_zone_unknown' }

  const writer = { ...everything, access: importingAccess(everything.access, run.type) }
  const entry = await entryOf(tx, writer, run.type, run.importId)
  if (entry === null) throw new Error('import: the entry of the upload is gone')
  const types = [run.type, ...typesToOpen(writer, run.type, entry)]
  const opens = new Set(types.filter((type) => mayOpenType(writer.access, entry, type)))
  const model = writer.models.types.get(run.type)
  const brought = {
    type: run.type,
    fields: model === undefined ? NONE : numbersBrought(model, entry),
  }
  const notHere = rows.flatMap((row) => refusedHere(row, { run, opens }) ?? [])
  const lineOf = new Map(rows.map(({ id, row }) => [id, row]))

  // before the records are locked: undoing begins with the operation as well
  const resumed =
    run.operationId === null ? null : await resumeOperation(tx, writer, run.operationId)
  if (resumed?.ok === false) return { outcome: resumed.code }
  const isNotHere = new Set(notHere.map(({ id }) => id))
  const cleared = await emptied(
    ...([tx, writer, run, rows.filter(({ id }) => !isNotHere.has(id)), clock] as const),
  )
  const early = [...notHere, ...cleared.refused]
  const prepared = await prepareRows(
    tx,
    writer,
    cleared.rows.map((row) => requestOf(row, { brought, proposes })),
    clock,
  )
  const { ids, unchanged } = prepared
  const { created, updated } = prepared.rows
  let operation = resumed?.operation ?? null
  let seqs: { readonly first: string | null; readonly last: string | null } = {
    first: null,
    last: null,
  }
  if (ids.length > 0) {
    operation ??= await openOperation(tx, writer, {
      ...{ kind: 'import', requestId: null, sourceRef: `import_run:${runId}` },
    })
    await writeRows(tx, writer, operation, prepared)
    seqs = await changesWritten(tx, writer, { runId, operation, ids })
  }
  // last of all, whoever decides takes the records first as well
  const { proposed, withdrawn, replaced } = await propose(tx, writer, {
    ...{ asks: prepared.asks, back: prepared.back },
    ...{ request: `${runId} ${String(part)}`, runId, operationId: null },
  })
  const waiting = proposed.filter(({ isNew }) => !isNew)
  const left = [
    ...prepared.left,
    ...waiting.map(({ recordId: id, path }) => ({ id, path, why: 'waits' as const })),
  ].map(({ id, path, why }) => ({ id, row: lineOf.get(id) ?? 0, path, why }))

  const versions = new Map([
    ...created.map(({ id }) => [id, 1] as const),
    ...updated.map(({ id, now }) => [id, now.version + 1] as const),
  ])
  const refused = [
    ...early,
    ...prepared.refused.map(({ id, code, fields }) => ({
      ...{ id, row: lineOf.get(id) ?? 0, code },
      // where and why, and never what stood there
      fields: fields.map((field) => ({ path: field.path, code: field.code })),
    })),
  ].sort((a, b) => a.row - b.row) as readonly RefusedRow[]
  const kept = prepared.kept.map(({ id, path }) => ({ id, row: lineOf.get(id) ?? 0, path }))
  const isWritten = new Set(ids)
  const sent = rows
    .filter(({ id }) => isWritten.has(id))
    .flatMap((row) => Object.keys(row.texts ?? {}))
  const texts = sent.length - kept.filter(({ id }) => isWritten.has(id)).length
  const reply: Reply = {
    written: ids.map((id) => ({ id, version: versions.get(id) ?? 1 })),
    unchanged: unchanged.map(({ id }) => id),
    ...{ refused, kept, proposed: proposed.length - waiting.length },
    ...(proposes ? { left } : {}),
    ...(withdrawn && {
      withdrawn: withdrawn.map(({ recordId: id, path }) => ({
        id,
        row: lineOf.get(id) ?? 0,
        path,
      })),
    }),
    ...(replaced !== undefined && { replaced }),
  }
  const soFar = askedWith(await askedOfRun(tx, everything, runId), {
    records: rows.length - ids.length - unchanged.length - refused.length,
    ...{ proposed: reply.proposed, withdrawn: withdrawn?.length ?? 0, replaced: replaced ?? 0 },
  })
  const stored: StoredReply = { ...reply, texts, ...(soFar && { asked: soFar }) }
  await sql`
    insert into import_chunk (account_id, project_id, run_id, part, digest, reply, record_ids, first_seq, last_seq,
                              created_by)
    values (${at.accountId}::uuid, ${at.projectId}::uuid, ${runId}::uuid, ${part}, ${digest},
            ${JSON.stringify(stored)}::jsonb, ${ids}::uuid[], ${seqs.first}::int8, ${seqs.last}::int8,
            ${userId}::uuid)`.execute(tx)
  await sql`
    update import_run i
       set operation_id = ${operation?.id ?? null}::uuid, planned = ${planned}, last_part = ${part},
           opened = opened + ${created.length}, changed = changed + ${updated.length},
           refused = refused + ${refused.length}, texts = texts + ${texts}, chunk_at = clock_timestamp()
     where i.id = ${runId}::uuid and ${inProject('i', at)}`.execute(tx)
  if (last) await moveRun(tx, at, run, ['done'])
  const now = await takeRun(tx, at, runId)
  if (now === null) throw new Error('import: the upload is gone')
  const response = { ...reply, part, replayed: false, run: await wholeView(tx, everything, now) }
  return { outcome: 'written', response, refused: prepared.refused, misfits: prepared.misfits }
}
