/** Writes records, one or many, as one operation (decision 0019 §1 "Yazma istekleri", §4). */
import { isObject } from '@qualitek/definition/json'
import type { ScopedDb } from '@qualitek/db/query'
import { clockAt } from '../model/clock.ts'
import type { Clock } from '../model/clock.ts'
import { LIMITS } from '../model/limits.ts'
import { sizeOf } from '../model/size.ts'
import { propose, proposedBefore } from '../proposals/propose.ts'
import type { Proposed, TakenBack } from '../proposals/propose.ts'
import { openOperation } from './operation.ts'
import { prepareRows } from './prepare.ts'
import type { PreparedRows } from './prepare.ts'
import type { RowRefused } from './refused.ts'
import { claimRequest } from './request.ts'
import { restarting } from './restart.ts'
import type { NewRecord, RequestRow, UpdatedRow } from './settled-row.ts'
import { valueOf } from './settled-row.ts'
import { writeRows } from './write-rows.ts'
import type { RecordWriter } from './writer.ts'

export interface WriteRecords {
  /** Made by the client, once for a request and all its repetitions. */
  readonly requestId: string
  /** On whose behalf the client sends it: another tab may have signed in as somebody else. */
  readonly person: string
  readonly rows: readonly RequestRow[]
}

/** What does not keep the record from being written. */
export interface RowWarning {
  readonly id: string
  readonly code: 'party_missing' | 'file_missing'
  readonly path: string
}

export interface NotRestored {
  readonly id: string
  /** A field of the record the person sees. */
  readonly path: string
}

export type Wrote =
  /** Of the whole request; nothing was written. */
  /** `time_zone_unknown`: the database has a zone for the project that this server has no clock for. */
  | { readonly outcome: 'person_changed' | 'too_large' | 'time_zone_unknown' }
  | {
      readonly outcome: 'written'
      /** Null: no record was written, and there is no operation. */
      readonly operationId: string | null
      readonly written: readonly string[]
      /** Of those that were written, and of those the request changes nothing of: the version each has now. */
      readonly versions: ReadonlyMap<string, number>
      /** Changes that change nothing: nothing was written for them. */
      readonly unchanged: readonly string[]
      readonly refused: readonly RowRefused[]
      readonly warnings: readonly RowWarning[]
      /** Fields of records from the bin a link of which did not come back: what it points to is deleted. */
      readonly notRestored: readonly NotRestored[]
      /** For the log and never for the answer: what a rule would have written and the fields do not take. */
      readonly misfits: PreparedRows['misfits']
      /** Values that wait for a yes; none unless a row says that it knows of them. */
      readonly proposed: readonly Proposed[]
      /** Only when there is any: where the side waited for a value and waits no longer (gives-way.ts). */
      readonly withdrawn?: readonly TakenBack[]
    }
  /** The request came before. Whoever answers it asks which of the records the person sees now. */
  | {
      readonly outcome: 'replayed'
      /** Null: the request wrote no record, and only asked for values. */
      readonly operationId: string | null
      readonly written: readonly string[]
      /** Named by the request, and the operation did nothing with it or something else; why is no longer known. */
      readonly notWritten: readonly string[]
      /** What it asked for, whatever became of it since. */
      readonly proposed: readonly Proposed[]
    }

/**
 * Whether the request carries more than one may (decision 0019 §4, "Sınırlar"). One record that is too large says so
 * itself when nothing else comes with it; beside others it counts as the most one may have.
 */
function isTooLarge(rows: readonly RequestRow[]): boolean {
  const { batch, record } = LIMITS
  if (rows.length > batch.records) return true
  const sentIn = (row: RequestRow): unknown =>
    row.op === 'update'
      ? row.changes
      : row.op === undefined || row.op === 'create'
        ? row.values
        : {}
  return rows.reduce((sum, row) => sum + (sizeOf(sentIn(row)) ?? record.values), 0) > batch.values
}

/** Of a record that is changed only the party the request took away: that it had none is no news. */
function warningsOfChange(
  { id, model, write, sees }: UpdatedRow,
  { access }: RecordWriter,
): readonly RowWarning[] {
  const { partyField, secondField } = access.compiled.types.get(model.id) ?? {}
  return [partyField, secondField].flatMap((path) =>
    path !== undefined && sees(path) && Object.hasOwn(write.data, path) && write.data[path] === null
      ? [{ id, code: 'party_missing' as const, path }]
      : [],
  )
}

function warningsOf(record: NewRecord, { access }: RecordWriter): readonly RowWarning[] {
  const { id, model, write } = record
  const { partyField, secondField } = access.compiled.types.get(model.id) ?? {}
  const read = access.record(model.id, 'read')
  const sees = (path: string): boolean =>
    read?.permits.some(({ visible }) => visible.has(path)) === true
  const parties = [partyField, secondField].flatMap((path) =>
    path === undefined || !sees(path) || valueOf(record, path) !== null ? [] : [path],
  )
  return [
    ...parties.map((path) => ({ id, code: 'party_missing' as const, path })),
    ...write.missingFiles.map((path) => ({ id, code: 'file_missing' as const, path })),
  ]
}

/** Another zone in its place would put a day into the records that is not the one on the site. */
export function clockIn(timeZone: string): Clock | null {
  try {
    return clockAt(new Date(), timeZone)
  } catch (error) {
    if (error instanceof RangeError) return null
    throw error
  }
}

/** What was done, or would have been. */
function versionsOf(prepared: PreparedRows): ReadonlyMap<string, number> {
  const { rows, unchanged } = prepared
  const { asks } = prepared
  const next = [...rows.updated, ...rows.deleted, ...rows.restored]
  return new Map([
    ...asks.map(({ recordId, version }) => [recordId, version] as const),
    ...rows.created.map(({ id }) => [id, 1] as const),
    ...next.map(({ id, now }) => [id, now.version + 1] as const),
    ...unchanged.map(({ id, now }) => [id, now.version] as const),
  ])
}

/** Where the request may ask for a value: in the fields it names, and in those of the items of a group. */
const placesAsked = (
  rows: readonly RequestRow[],
): readonly { readonly recordId: string; readonly path: string }[] =>
  rows.flatMap((row) =>
    row.op === 'update' && row.proposes === true && isObject(row.changes)
      ? Object.entries(row.changes)
          .flatMap(([name, value]) => [
            name,
            ...(isObject(value)
              ? Object.entries(value).flatMap(([item, parts]) =>
                  isObject(parts) ? Object.keys(parts).map((part) => `${item}.${part}`) : [],
                )
              : []),
          ])
          .map((path) => ({ recordId: row.id, path }))
      : [],
  )

export async function writeRecords(
  tx: ScopedDb,
  writer: RecordWriter,
  { requestId, person, rows }: WriteRecords,
): Promise<Wrote> {
  // before the request is looked for: what it did is told to nobody else
  if (person !== writer.userId) return { outcome: 'person_changed' }
  if (isTooLarge(rows)) return { outcome: 'too_large' }
  const knows = rows.some((row) => row.op === 'update' && row.proposes === true)
  const { timeZone, done } = await restarting(() => claimRequest(tx, writer, requestId))
  if (done !== null) {
    const { operationId, records, reverts, kind } = done
    // neither an undoing nor the rules did anything a write asks for, although they may have changed the same records
    if (reverts !== null || kind === 'rule_apply') {
      const notWritten = rows.map(({ id }) => id)
      return { outcome: 'replayed', operationId, written: [], notWritten, proposed: [] }
    }
    const proposed = knows ? await proposedBefore(tx, writer, { operationId }) : []
    const isAsked = new Set(proposed.map(({ recordId }) => recordId))
    // the same id with other work in it, or another type, is another request: that was not done
    const notWritten = rows.flatMap(({ id, type, op = 'create' }) => {
      const [did, of] = records.get(id) ?? []
      return (did === op && of === type) || isAsked.has(id) ? [] : [id]
    })
    const others = new Set(notWritten)
    const written = [...records.keys()].filter((id) => !others.has(id))
    return { outcome: 'replayed', operationId, written, notWritten, proposed }
  }
  if (knows) {
    const places = placesAsked(rows)
    const proposed = await proposedBefore(tx, writer, { request: requestId, places })
    const isAsked = new Set(proposed.map(({ recordId }) => recordId))
    const notWritten = rows.flatMap(({ id }) => (isAsked.has(id) ? [] : [id]))
    if (proposed.length > 0)
      return { outcome: 'replayed', operationId: null, written: [], notWritten, proposed }
  }
  const clock = clockIn(timeZone)
  if (clock === null) return { outcome: 'time_zone_unknown' }
  const prepared = await prepareRows(tx, writer, rows, clock)
  const { refused, ids } = prepared
  const told = {
    ...{ refused, misfits: prepared.misfits, versions: versionsOf(prepared) },
    unchanged: prepared.unchanged.map(({ id }) => id),
  }
  const { asks, back } = prepared
  const request = { asks, back, request: requestId, runId: null }
  if (ids.length === 0)
    return {
      ...(await propose(tx, writer, { ...request, operationId: null })),
      ...{ outcome: 'written', operationId: null, written: [], ...told },
      ...{ warnings: [], notRestored: [] },
    }
  const kind = ids.length === 1 ? 'edit' : 'bulk_edit'
  const operation = await openOperation(tx, writer, { kind, requestId })
  const written = await writeRows(tx, writer, operation, prepared)
  const { created, updated, restored } = prepared.rows
  // last of all: whoever decides takes the records first as well
  const asked = await propose(tx, writer, { ...request, operationId: operation.id })
  return {
    ...{ outcome: 'written', operationId: operation.id, written, ...asked, ...told },
    warnings: [
      ...created.flatMap((record) => warningsOf(record, writer)),
      ...updated.flatMap((row) => warningsOfChange(row, writer)),
    ],
    notRestored: restored.flatMap(({ id, lost, sees }) =>
      lost.filter(sees).map((path) => ({ id, path })),
    ),
  }
}
