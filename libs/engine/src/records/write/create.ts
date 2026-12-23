/** Opens records, one or many, as one operation (decision 0019 §1 "Yazma istekleri", §4). */
import type { ScopedDb } from '@qualitek/db/query'
import { clockAt } from '../model/clock.ts'
import type { Clock } from '../model/clock.ts'
import { LIMITS } from '../model/limits.ts'
import { sizeOf } from '../model/size.ts'
import { openOperation } from './operation.ts'
import { prepareRows } from './prepare.ts'
import type { RowRefused } from './refused.ts'
import { claimRequest } from './request.ts'
import { restarting } from './restart.ts'
import type { NewRecord, NewRow } from './settled-row.ts'
import { valueOf } from './settled-row.ts'
import { writeRows } from './write-rows.ts'
import type { RecordWriter } from './writer.ts'

export interface CreateRequest {
  /** Made by the client, once for a request and all its repetitions. */
  readonly requestId: string
  /** On whose behalf the client sends it: another tab may have signed in as somebody else. */
  readonly person: string
  readonly rows: readonly NewRow[]
}

/** What does not keep the record from being written. */
export interface RowWarning {
  readonly id: string
  readonly code: 'party_missing' | 'file_missing'
  readonly path: string
}

export type Created =
  /** Of the whole request; nothing was written. */
  /** `time_zone_unknown`: the database has a zone for the project that this server has no clock for. */
  | { readonly outcome: 'person_changed' | 'too_large' | 'time_zone_unknown' }
  | {
      readonly outcome: 'written'
      /** Null: no record was written, and there is no operation. */
      readonly operationId: string | null
      readonly written: readonly string[]
      readonly refused: readonly RowRefused[]
      readonly warnings: readonly RowWarning[]
    }
  /** The request came before. Whoever answers it asks which of the records the person sees now. */
  | {
      readonly outcome: 'replayed'
      readonly operationId: string
      readonly written: readonly string[]
      /** Named by the request and not in the operation; why is no longer known. */
      readonly notWritten: readonly string[]
    }

/** Whether the request carries more than one may (decision 0019 §4, "Sınırlar"); one record too large says so itself. */
function isTooLarge(rows: readonly NewRow[]): boolean {
  const { batch } = LIMITS
  if (rows.length > batch.records) return true
  return rows.reduce((sum, { values }) => sum + (sizeOf(values) ?? 0), 0) > batch.values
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
function clockIn(timeZone: string): Clock | null {
  try {
    return clockAt(new Date(), timeZone)
  } catch (error) {
    if (error instanceof RangeError) return null
    throw error
  }
}

export async function createRecords(
  tx: ScopedDb,
  writer: RecordWriter,
  { requestId, person, rows }: CreateRequest,
): Promise<Created> {
  // before the request is looked for: what it did is told to nobody else
  if (person !== writer.userId) return { outcome: 'person_changed' }
  if (isTooLarge(rows)) return { outcome: 'too_large' }
  const { timeZone, done } = await restarting(() => claimRequest(tx, writer, requestId))
  if (done !== null) {
    const written = new Set(done.recordIds)
    return {
      ...{ outcome: 'replayed', operationId: done.operationId, written: done.recordIds },
      notWritten: rows.map(({ id }) => id).filter((id) => !written.has(id)),
    }
  }
  const clock = clockIn(timeZone)
  if (clock === null) return { outcome: 'time_zone_unknown' }
  const prepared = await prepareRows(tx, writer, rows, clock)
  const { records, refused } = prepared
  if (records.length === 0)
    return { outcome: 'written', operationId: null, written: [], refused, warnings: [] }
  const kind = records.length === 1 ? 'edit' : 'bulk_edit'
  const operation = await openOperation(tx, writer, { kind, requestId })
  const written = await writeRows(tx, writer, operation, prepared)
  const warnings = records.flatMap((record) => warningsOf(record, writer))
  return { outcome: 'written', operationId: operation.id, written, refused, warnings }
}
