/**
 * An upload as it stands (decision 0034 §2): opened before anything is written, read by whoever may, and ended where it
 * is. Which status follows which only RUN_MOVES says.
 */
import { sql } from '@qualitek/db/query'
import type { RawBuilder, ScopedDb } from '@qualitek/db/query'
import { importingAccess } from '../../access/import-rights.ts'
import { findOperation } from '../../access/operation-list.ts'
import { inProject } from '../../access/sql-parts.ts'
import type { InProject } from '../../access/sql-parts.ts'
import type { Access, RecordAction } from '../../access/types.ts'
import { IMPORT_LIMITS } from '../model/import-limits.ts'
import type { RecordReader } from '../read/load.ts'
import { restarting } from '../write/restart.ts'
import type { RecordWriter } from '../write/writer.ts'
import { mayMove } from './contract.ts'
import type { AskedOfRun, ImportRunsOf, ImportRunView, RunRequest, RunStatus } from './contract.ts'
import { hasMapping } from './mapping.ts'
import { addedByPerson, emptyColumnsOf } from './new-fields.ts'

/** A row of import_run, with what its parts say of the undoing. */
export interface StoredRun {
  readonly id: string
  readonly type: string
  readonly status: RunStatus
  readonly operationId: string | null
  readonly partyId: string | null
  readonly versionId: string
  readonly importId: string
  readonly mappingId: string | null
  readonly fileName: string
  readonly fileHash: string
  readonly fileRows: number
  readonly fileSource: string | null
  /** Columns that were added for it. */
  readonly newFields: readonly string[]
  readonly planned: number
  readonly opened: number
  readonly changed: number
  readonly refused: number
  readonly texts: number
  readonly lastPart: number
  readonly nextUndo: number | null
  readonly isLate: boolean
  readonly by: string
}

const COLUMNS = sql`
  i.id, i.record_type as type, i.status, i.operation_id as "operationId", i.actor_party_id as "partyId",
  i.definition_version_id as "versionId", i.import_id as "importId", i.mapping_id as "mappingId",
  i.file_name as "fileName", i.file_hash as "fileHash", i.file_rows as "fileRows",
  i.file_source as "fileSource", i.new_fields as "newFields",
  i.planned, i.opened, i.changed, i.refused, i.texts, i.last_part as "lastPart", i.created_by as "by",
  i.chunk_at < clock_timestamp() - make_interval(secs => ${IMPORT_LIMITS.staleAfterMs / 1000}) as "isLate",
  (select c.part from import_chunk c
    where c.run_id = i.id and c.project_id = i.project_id and c.undone_at is null
    order by c.part desc limit 1) as "nextUndo"`

async function storedRuns(
  tx: ScopedDb,
  at: InProject,
  which: RawBuilder<unknown>,
): Promise<readonly StoredRun[]> {
  const { rows } = await sql<StoredRun>`
    select ${COLUMNS} from import_run i where ${inProject('i', at)} and ${which}`.execute(tx)
  return rows
}

export async function findRun(tx: ScopedDb, at: InProject, id: string): Promise<StoredRun | null> {
  return (await storedRuns(tx, at, sql`i.id = ${id}::uuid`))[0] ?? null
}

/**
 * Takes the row of the upload until the transaction ends: whoever writes a part, ends it or undoes it begins with it.
 * One that is taken begins the request again, unless it may wait. Read after it is there, in a statement that sees what
 * the last one wrote.
 */
export async function takeRun(
  tx: ScopedDb,
  at: InProject,
  id: string,
  { waitMs = 0 }: { readonly waitMs?: number } = {},
): Promise<StoredRun | null> {
  const lock = sql`select 1 from import_run i where i.id = ${id}::uuid and ${inProject('i', at)} for no key update`
  await restarting(async () => {
    if (waitMs > 0) {
      await sql`select pg_catalog.set_config('lock_timeout', ${String(waitMs)}, true)`.execute(tx)
      await sql`${lock}`.execute(tx)
      await sql`set local lock_timeout to default`.execute(tx)
    } else await sql`${lock} nowait`.execute(tx)
  })
  return findRun(tx, at, id)
}

/** Of an upload that goes on after a break: only their own, into the type; of any other it is not said that it is there. */
export async function operationOfRun(
  tx: ScopedDb,
  { at, userId }: Pick<RecordWriter, 'at' | 'userId'>,
  { runId, type }: { readonly runId: string; readonly type: string },
): Promise<string | null | undefined> {
  const run = await findRun(tx, at, runId)
  return run === null || run.by !== userId || run.type !== type ? undefined : run.operationId
}

export interface RunViewer {
  readonly access: Access
  readonly userId: string
}

const ofEveryCompany = ({ access }: RunViewer, type: string, action: RecordAction): boolean =>
  access.record(type, action)?.permits.some(({ reach }) => reach === 'all') === true

/**
 * Who may undo an upload at all: whoever uploads, and who may change (and, when it opened any, delete) the records of
 * every company. The one place that says so: undoing ends an upload for good, so it is not for who sees only a part of
 * it. Every record is asked for as well when it is undone.
 */
export const mayUndoRun = (viewer: RunViewer, { by, type, opened }: StoredRun): boolean =>
  by === viewer.userId ||
  (ofEveryCompany(viewer, type, 'update') &&
    (opened === 0 || ofEveryCompany(viewer, type, 'delete')))

/** Whoever may import records of every company is told what a file is called: the name may be that of a company. */
const seesFileName = (viewer: RunViewer, { by, type }: StoredRun): boolean =>
  by === viewer.userId || ofEveryCompany(viewer, type, 'import')

/** They count records of other companies too: only for who is told the name of the file or may undo it. */
type RunNumbers = Pick<
  ImportRunView,
  'planned' | 'opened' | 'changed' | 'refused' | 'texts' | 'lastPart' | 'nextUndo'
>
const NO_NUMBERS: RunNumbers = {
  ...{ planned: null, opened: null, changed: null, refused: null, texts: null },
  ...{ lastPart: null, nextUndo: null },
}

export function viewOfRun(viewer: RunViewer, run: StoredRun): ImportRunView {
  const { id, type, status, lastPart, nextUndo } = run
  const { planned, opened, changed, refused, texts } = run
  const isOwn = run.by === viewer.userId
  const [seesName, mayUndo] = [seesFileName(viewer, run), mayUndoRun(viewer, run)]
  const numbers = { planned, opened, changed, refused, texts, lastPart, nextUndo }
  return {
    ...{ id, type, status },
    ...(seesName || mayUndo ? numbers : NO_NUMBERS),
    isStale: run.isLate && (status === 'writing' || status === 'undoing'),
    fileName: seesName ? run.fileName : null,
    fileHash: isOwn ? run.fileHash : null,
    canResume: isOwn && status === 'writing',
    canUndo: status !== 'undone' && mayUndo,
  }
}

/** Every part keeps the sums up to itself with its answer: all of them together are too much to read each time. */
export async function askedOfRun(
  tx: ScopedDb,
  { at }: Pick<RecordReader, 'at'>,
  runId: string,
): Promise<AskedOfRun | null> {
  const { rows } = await sql<{ asked: AskedOfRun | null }>`
    select c.reply -> 'asked' as asked from import_chunk c
     where c.run_id = ${runId}::uuid and ${inProject('c', at)} order by c.part desc limit 1`.execute(
    tx,
  )
  return rows[0]?.asked ?? null
}

/** `viewOfRun` with what the upload asked for, for who is told its numbers. */
export async function wholeView(
  tx: ScopedDb,
  viewer: RunViewer & Pick<RecordReader, 'at'>,
  run: StoredRun,
): Promise<ImportRunView> {
  const view = viewOfRun(viewer, run)
  const asked = view.lastPart === null ? null : await askedOfRun(tx, viewer, run.id)
  return asked === null ? view : { ...view, asked }
}

/** Whoever uploads, and who is told of a change it made (operation-list.ts). For anybody else there is none. */
export async function seesRun(
  tx: ScopedDb,
  { access, models, userId, at }: Pick<RecordReader, 'access' | 'models' | 'userId' | 'at'>,
  run: StoredRun,
): Promise<boolean> {
  if (run.by === userId) return true
  if (run.operationId === null) return false
  const viewer = { access, models, userId, people: access.people }
  return (await findOperation(tx, viewer, run.operationId, at)) !== null
}

export async function readRun(
  tx: ScopedDb,
  reader: Pick<RecordReader, 'access' | 'models' | 'userId' | 'at'>,
  id: string,
): Promise<ImportRunView | null> {
  const run = await findRun(tx, reader.at, id)
  return run !== null && (await seesRun(tx, reader, run)) ? wholeView(tx, reader, run) : null
}

/** Of operations the person is told of already: that is not asked again. */
export const importRunsOf: ImportRunsOf = async (tx, reader, operationIds) => {
  if (operationIds.length === 0) return new Map()
  const runs = await storedRuns(tx, reader.at, sql`i.operation_id = any (${operationIds}::uuid[])`)
  const empty = await emptyColumnsOf(tx, reader, runs)
  return new Map(
    runs.flatMap((run) =>
      run.operationId === null
        ? []
        : [[run.operationId, withEmpty(viewOfRun(reader, run), empty)] as const],
    ),
  )
}

/** With the columns that came with it and are left empty. */
const withEmpty = (
  view: ImportRunView,
  empty: Awaited<ReturnType<typeof emptyColumnsOf>>,
): ImportRunView => {
  const emptyColumns = empty.get(view.id)
  return emptyColumns === undefined ? view : { ...view, emptyColumns }
}

/** `viewOfRun` of one that was undone. */
export const undoneView = async (
  tx: ScopedDb,
  viewer: RunViewer & Pick<RecordReader, 'at'>,
  run: StoredRun,
): Promise<ImportRunView> =>
  withEmpty(viewOfRun(viewer, run), await emptyColumnsOf(tx, viewer, [run]))

/** An upload of the person that no operation they are told of speaks for. */
export interface UntoldRun {
  /** Null: it has written nothing. */
  readonly operationId: string | null
  readonly view: ImportRunView
  readonly startedAt: Date
  readonly by: string
  readonly partyId: string | null
}

/** A page of operations: between two of them, which tell the time by their ids, and the ones it has. */
export interface PageOfOperations {
  readonly before: string | null
  readonly after: string | null
  readonly told: readonly string[]
}

/**
 * Whoever uploads is told of every upload of theirs, as `seesRun` says, but of one that has neither written anything nor
 * opened a company, nor asked for a value. The list of operations leaves out one that wrote nothing, and one whose
 * records are all in the bin.
 */
export async function untoldRuns(
  tx: ScopedDb,
  reader: Pick<RecordReader, 'access' | 'models' | 'userId' | 'at'>,
  { before, after, told }: PageOfOperations,
): Promise<readonly UntoldRun[]> {
  const { at, userId } = reader
  const { rows } = await sql<StoredRun & { startedAt: Date }>`
    select ${COLUMNS}, coalesce(o.started_at, i.created_at) as "startedAt"
      from import_run i left join operation o on o.id = i.operation_id and ${inProject('o', at)}
     where ${inProject('i', at)} and i.created_by = ${userId}::uuid
       and case when i.operation_id is null
                then (i.id in (select p.import_run_id from party p
                                where ${inProject('p', at)} and p.import_run_id is not null)
                      or exists (select 1 from value_proposal v where v.run_id = i.id and ${inProject('v', at)}))
                     and (${before}::uuid is null or i.created_at < uuid_extract_timestamp(${before}::uuid))
                     and (${after}::uuid is null or i.created_at >= uuid_extract_timestamp(${after}::uuid))
                else i.operation_id <> all (${told}::uuid[])
                     and (${before}::uuid is null or i.operation_id < ${before}::uuid)
                     and (${after}::uuid is null or i.operation_id > ${after}::uuid) end
     order by "startedAt" desc, i.id`.execute(tx)
  const empty = await emptyColumnsOf(tx, reader, rows)
  return rows.map((run) => {
    const { operationId, startedAt, by, partyId } = run
    return { view: withEmpty(viewOfRun(reader, run), empty), operationId, startedAt, by, partyId }
  })
}

export type RunOpened =
  | { readonly outcome: 'opened'; readonly run: ImportRunView }
  | {
      readonly outcome:
        | 'person_changed'
        /** The id is that of somebody else's, or of another project: which of them is not said. */
        | 'not_found'
        | 'forbidden'
        | 'run_taken'
        | 'unknown_import'
        | 'unknown_mapping'
    }

/** What the entry of the definition says; null: there is none for this type. */
async function importMode(
  tx: ScopedDb,
  { at }: Pick<RecordWriter, 'at'>,
  { versionId, importId, type }: Pick<StoredRun, 'versionId' | 'importId' | 'type'>,
): Promise<string | null> {
  const { rows } = await sql<{ mode: string | null }>`
    select v.document #>> array['imports', ${importId}::text, 'mode'] as mode from definition_version v
     where v.id = ${versionId}::uuid and ${inProject('v', at)}
       and v.document #>> array['imports', ${importId}::text, 'record_type'] = ${type}`.execute(tx)
  return rows[0]?.mode ?? null
}

/** Opens an upload; the same request again finds it as it is by now. Writes no record. */
export async function openRun(
  tx: ScopedDb,
  writer: RecordWriter,
  id: string,
  asked: RunRequest,
): Promise<RunOpened> {
  const { access, at, userId, partyId, definitionVersionId } = writer
  const { type, importId, mappingId, fileName, fileHash, fileRows } = asked
  const fileSource = asked.fileSource ?? null
  const newFields = asked.newFields ?? []
  if (asked.person !== userId) return { outcome: 'person_changed' }
  const rights = importingAccess(access, type)
  if (rights.record(type, 'create') === null && rights.record(type, 'update') === null)
    return { outcome: 'forbidden' }
  const there = await findRun(tx, at, id)
  if (there === null) {
    const entry = { versionId: definitionVersionId, importId, type }
    if ((await importMode(tx, writer, entry)) === null) return { outcome: 'unknown_import' }
    if (mappingId !== null && !(await hasMapping(tx, writer, mappingId, type)))
      return { outcome: 'unknown_mapping' }
    const added = await addedByPerson(tx, writer, type, newFields)
    // of another project it is not seen, and then there is none
    await sql`
      insert into import_run (id, account_id, project_id, actor_party_id, definition_version_id, record_type,
                              import_id, mapping_id, file_name, file_hash, file_rows, file_source, new_fields,
                              created_by)
      values (${id}::uuid, ${at.accountId}::uuid, ${at.projectId}::uuid, ${partyId}::uuid,
              ${definitionVersionId}::uuid, ${type}, ${importId}, ${mappingId}::uuid, ${fileName}, ${fileHash},
              ${fileRows}, ${fileSource}, ${added}::text[], ${userId}::uuid)
      on conflict (id) do nothing`.execute(tx)
  }
  const run = there ?? (await findRun(tx, at, id))
  if (run === null || run.by !== userId) return { outcome: 'not_found' }
  const isSame =
    run.type === type &&
    run.importId === importId &&
    run.mappingId === mappingId &&
    run.fileName === fileName &&
    run.fileHash === fileHash &&
    run.fileRows === fileRows &&
    run.fileSource === fileSource &&
    run.newFields.every((field) => newFields.includes(field))
  return isSame ? { outcome: 'opened', run: viewOfRun(writer, run) } : { outcome: 'run_taken' }
}

/** From where it stands to `to`, over every status between. */
export async function moveRun(
  tx: ScopedDb,
  at: InProject,
  run: StoredRun,
  to: readonly RunStatus[],
): Promise<void> {
  let from = run.status
  for (const next of to) {
    if (!mayMove(from, next)) throw new Error(`import: from ${from} to ${next}`)
    from = next
  }
  const isEnd = from === 'done' || from === 'stopped' || from === 'undone'
  await sql`
    update import_run i set status = ${from}, chunk_at = clock_timestamp(),
           finished_at = ${isEnd ? sql`clock_timestamp()` : sql`null`}
     where i.id = ${run.id}::uuid and ${inProject('i', at)}`.execute(tx)
}

export type RunStopped =
  | { readonly outcome: 'stopped'; readonly run: ImportRunView }
  | { readonly outcome: 'person_changed' | 'not_found' | 'not_resumable' }

/** What is written stays, and the upload no longer says that it is half done. */
export async function stopRun(
  tx: ScopedDb,
  writer: RecordWriter,
  { id, person }: { readonly id: string; readonly person: string },
): Promise<RunStopped> {
  if (person !== writer.userId) return { outcome: 'person_changed' }
  const run = await takeRun(tx, writer.at, id)
  if (run === null || run.by !== writer.userId) return { outcome: 'not_found' }
  if (run.status !== 'stopped') {
    if (run.status !== 'writing') return { outcome: 'not_resumable' }
    await moveRun(tx, writer.at, run, ['stopped'])
  }
  return { outcome: 'stopped', run: await wholeView(tx, writer, { ...run, status: 'stopped' }) }
}
