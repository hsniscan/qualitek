/**
 * The yes and the no to values that wait for one (decision 0034 §7). A yes is a write like any other, by the one writer
 * of records: the value is taken from what was asked for and never from the request, part by part in one operation that is
 * undone as a whole. A no changes no record, so there is no operation.
 *
 * Locks, as everywhere: the uploads, the operation, the records, and last of all what waits. What was read before is read once more
 * after them, and the request begins again if it is no longer so.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { RestartScope, sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import type { Condition } from '../../access/sql-parts.ts'
import { inProject } from '../../access/sql-parts.ts'
import { undoneChains } from '../import/undone-binds.ts'
import type { Clock } from '../model/clock.ts'
import { IMPORT_LIMITS } from '../model/import-limits.ts'
import { sameValue } from '../model/values.ts'
import { MOST_BOUND } from '../read/bind-check.ts'
import type { Misfit } from '../write/fill-turns.ts'
import { openOperation, resumeOperation } from '../write/operation.ts'
import type { Resumed } from '../write/operation.ts'
import { prepareRows } from '../write/prepare.ts'
import type { PreparedRows } from '../write/prepare.ts'
import type { RowCode, RowRefused } from '../write/refused.ts'
import { claimRequest } from '../write/request.ts'
import { restarting } from '../write/restart.ts'
import { clockIn } from '../write/write-records.ts'
import { writeRows } from '../write/write-rows.ts'
import type { RecordWriter } from '../write/writer.ts'
import { lockProposals } from './close.ts'
import { stillAsked } from './open.ts'
import { among, conditionsOf, pathsOf, standsAt, waitingFields } from './read.ts'
import { YESES } from './types.ts'

/** Of one part. */
export const DECIDED_AT_ONCE = { values: 2000, records: 400 } as const

export interface AcceptAsked {
  /** Made by the client, once for all parts and all their repetitions. */
  readonly requestId: string
  /** On whose behalf the client sends it. */
  readonly person: string
  /** Each once; at most DECIDED_AT_ONCE.values. */
  readonly ids: readonly string[]
}

export type NotDecidedCode =
  /** There is none, or the person is not told of it; or its record is in the bin. */
  | 'not_found'
  /** They see it as one of the side that asked, and may not decide it. */
  | 'forbidden'
  /** Somebody decided before, or whoever asked took it back. */
  | 'decided'
  /** The request has another one for the same place: one of them is to be chosen. */
  | 'same_place'
  /** Something else stands there than when it was asked for. */
  | 'value_changed'
  /** The record does not take it: as for any other write. */
  | Exclude<RowCode, 'not_found' | 'forbidden' | 'doubt_gone' | 'version_conflict'>

/** It still waits, or somebody else has decided. */
export interface NotDecided {
  readonly id: string
  readonly code: NotDecidedCode
  readonly fields: RowRefused['fields']
}

export type Accepted =
  /** Of the whole request; nothing was written. */
  | {
      readonly outcome:
        | 'person_changed'
        | 'time_zone_unknown'
        /** The id of the request belongs to one that did something else. */
        | 'request_taken'
        /** More records than one part may have. */
        | 'part_too_large'
        /** More than can be undone at once, with the parts before. */
        | 'too_many_records'
        | Extract<Resumed, { readonly ok: false }>['code']
    }
  | {
      readonly outcome: 'accepted'
      /** Null: no part of the request has written anything yet. */
      readonly operationId: string | null
      /** Of this part, also when it came before. */
      readonly written: readonly string[]
      /** Accepted, and there was nothing to write: the value stood there, or the person had accepted it before. */
      readonly already: readonly string[]
      /** In the order of the request. */
      readonly skipped: readonly NotDecided[]
      /** For the log and never for the answer. */
      readonly refused: readonly RowRefused[]
      readonly misfits: readonly Misfit[]
    }

export interface RejectAsked {
  readonly person: string
  readonly ids: readonly string[]
  /** For all of them; whoever asked reads it. 1 to 500 characters. */
  readonly note?: string | undefined
}
export type Rejected =
  | { readonly outcome: 'person_changed' }
  | {
      readonly outcome: 'rejected'
      /** Those they rejected before too: an answer that was lost is asked for again. */
      readonly rejected: readonly string[]
      readonly skipped: readonly {
        readonly id: string
        readonly code: 'not_found' | 'forbidden' | 'decided'
      }[]
    }

/** One that was asked for, and its record as it stands. */
interface Pending {
  readonly id: string
  readonly recordId: string
  readonly version: number
  readonly path: string
  readonly data: JsonObject
  readonly before: JsonValue | null
  readonly value: JsonValue | null
  readonly status: string
  readonly operationId: string | null
  readonly decidedBy: string | null
  readonly mayDecide: boolean
}

type Found = ReadonlyMap<string, Pending>

/** Those of the ids the person is told of. */
async function pending(
  tx: ScopedDb,
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  ids: readonly string[],
): Promise<Found> {
  const fields = waitingFields(writer, grant.type)
  if (fields.length === 0) return new Map()
  const { decide, own } = conditionsOf(writer, grant, fields)
  const { rows } = await sql<Pending>`
    select v.id, v.record_id as "recordId", r.version, v.path, r.data, v.before, v.value, v.status,
           v.operation_id as "operationId", v.decided_by as "decidedBy", ${decide} is true as "mayDecide"
      from ${among(writer, grant.type)} and v.id = any (${ids}::uuid[]) and (${decide} or ${own})
       and ${stillAsked(writer.at)}`.execute(tx)
  return new Map(rows.map((row) => [row.id, row]))
}

const ofIds = (ids: readonly string[]): Condition => sql<boolean>`v.id = any (${ids}::uuid[])`

/**
 * From the first step of undoing an upload on nobody says yes to what it asked for (stillAsked), though it is closed part
 * by part: the step keeps the upload, and so does a yes, which reads only then whether it is being undone. Shared: two
 * people who decide do not wait for each other.
 */
async function keepUploads(
  tx: ScopedDb,
  { at }: RecordWriter,
  ids: readonly string[],
  waitMs: number,
): Promise<void> {
  await restarting(async () => {
    await sql`select pg_catalog.set_config('lock_timeout', ${String(waitMs)}, true)`.execute(tx)
    await sql`
      select 1 from import_run i
       where ${inProject('i', at)} and i.id in (
         select v.run_id from value_proposal v where ${inProject('v', at)} and ${ofIds(ids)})
       order by i.id for share`.execute(tx)
    await sql`set local lock_timeout to default`.execute(tx)
  })
}

/** After the locks: one that was decided meanwhile, or is no longer the person's to decide, begins the request again. */
async function stillOpen(
  tx: ScopedDb,
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0) return
  await lockProposals(tx, writer, ofIds(ids))
  const now = await pending(tx, writer, grant, ids)
  const isOpen = (id: string): boolean => {
    const one = now.get(id)
    return one?.status === 'open' && one.mayDecide
  }
  if (!ids.every(isOpen)) throw new RestartScope('raced')
}

/** `operationId` null: of a yes that wrote nothing, and of a no. */
async function close(
  tx: ScopedDb,
  { at, userId, partyId }: RecordWriter,
  ids: readonly string[],
  how: {
    readonly status: 'accepted' | 'rejected'
    readonly operationId?: string
    readonly note?: string | undefined
  },
): Promise<void> {
  if (ids.length === 0) return
  const { status, operationId = null, note = null } = how
  await restarting(() =>
    sql`update value_proposal v
           set status = ${status}, decided_by = ${userId}::uuid, decided_party_id = ${partyId}::uuid,
               decided_at = clock_timestamp(), operation_id = ${operationId}::uuid, decision_note = ${note}
         where ${inProject('v', at)} and v.status = 'open' and ${ofIds(ids)}`.execute(tx),
  )
}

const placeOf = ({ recordId, path }: Pending): string => `${recordId} ${path}`
const standsIn = ({ data, path: place }: Pending, pathOf: ReadonlyMap<string, string>): JsonValue =>
  standsAt(data, { path: pathOf.get(place) ?? place, place })

/** What a row of the writer says of one record: all its values, each where the definition has it. */
function changesOf(
  values: readonly Pending[],
  pathOf: ReadonlyMap<string, string>,
): Record<string, unknown> {
  const changes = new Map<string, unknown>()
  const groups = new Map<string, Map<string, Map<string, JsonValue | null>>>()
  for (const { path: place, value } of values) {
    const [field = '', part] = (pathOf.get(place) ?? place).split('.')
    const [item = ''] = place.split('.')
    if (part === undefined) changes.set(field, value)
    else {
      const items = groups.get(field) ?? new Map<string, Map<string, JsonValue | null>>()
      items.set(item, (items.get(item) ?? new Map<string, JsonValue | null>()).set(part, value))
      groups.set(field, items)
    }
  }
  const plain = [...groups].map(([field, items]) => [
    field,
    Object.fromEntries([...items].map(([item, parts]) => [item, Object.fromEntries(parts)])),
  ])
  return { ...Object.fromEntries(changes), ...(Object.fromEntries(plain) as object) }
}

interface Ready {
  readonly prepared: PreparedRows
  /** Those of the records that are written, or hold the value already. */
  readonly good: readonly Pending[]
  readonly bad: readonly NotDecided[]
  readonly refused: readonly RowRefused[]
}

/** What a refusal says of one value; nothing: another value of the record is the reason, or the record as a whole. */
function refusedAt(
  { fields }: RowRefused,
  { path: place }: Pending,
  pathOf: ReadonlyMap<string, string>,
): RowRefused['fields'] {
  const path = pathOf.get(place) ?? place
  return fields.filter(
    (one) => one.path === path && (!('item' in one) || place.startsWith(`${one.item}.`)),
  )
}

/**
 * Values of one record are decided each by itself (decision 235), so one that the record does not take is left out and
 * the rest is asked again. Ends: every turn leaves out a value at least.
 */
async function ready(
  tx: ScopedDb,
  writer: RecordWriter,
  type: string,
  values: readonly Pending[],
  { clock, pathOf }: { readonly clock: Clock; readonly pathOf: ReadonlyMap<string, string> },
): Promise<Ready> {
  const bad: NotDecided[] = []
  const refused: RowRefused[] = []
  let good = values
  for (;;) {
    const rows = [...Map.groupBy(good, ({ recordId }) => recordId)].map(([id, all]) => ({
      ...({ op: 'update', type, id, version: all[0]?.version ?? 0, loads: true } as const),
      changes: changesOf(all, pathOf),
    }))
    const prepared = await prepareRows(tx, writer, rows, clock)
    if (prepared.refused.length === 0) return { prepared, good, bad, refused }
    const why = new Map(prepared.refused.map((one) => [one.id, one]))
    // somebody wrote into the record since it was read here
    if (prepared.refused.some(({ code }) => code === 'version_conflict'))
      throw new RestartScope('raced')
    refused.push(...prepared.refused)
    const named = new Set(
      good.flatMap((one) => {
        const row = why.get(one.recordId)
        return row !== undefined && refusedAt(row, one, pathOf).length > 0 ? [one.recordId] : []
      }),
    )
    good = good.filter((one) => {
      const row = why.get(one.recordId)
      if (row === undefined) return true
      const fields = refusedAt(row, one, pathOf)
      if (named.has(one.recordId) && fields.length === 0) return true
      bad.push({ id: one.id, code: row.code as NotDecidedCode, fields })
      return false
    })
  }
}

interface Sorted {
  readonly written: readonly string[]
  /** Accepted by the person before, in another request or without a write. */
  readonly before: readonly string[]
  /** The value stands there by now. */
  readonly same: readonly Pending[]
  readonly toWrite: readonly Pending[]
  readonly bad: readonly NotDecided[]
}

/** What is to be done with each, before any of them is locked. */
async function sortedOut(
  tx: ScopedDb,
  writer: RecordWriter,
  {
    ids,
    found,
    operationId,
    pathOf,
  }: {
    readonly ids: readonly string[]
    readonly found: Found
    readonly operationId: string | null
    readonly pathOf: ReadonlyMap<string, string>
  },
): Promise<Sorted> {
  const all = [...found.values()]
  const open = all.filter(({ status, mayDecide }) => status === 'open' && mayDecide)
  const at = Map.groupBy(open, placeOf)
  const undone = await undoneChains(
    tx,
    writer,
    all.flatMap(({ operationId: id }) => id ?? []),
  )
  const sorted = {
    ...{ written: [] as string[], before: [] as string[] },
    ...{ same: [] as Pending[], toWrite: [] as Pending[], bad: [] as NotDecided[] },
  }
  for (const id of ids) {
    const one = found.get(id)
    const skip = (code: NotDecidedCode): unknown => sorted.bad.push({ id, code, fields: [] })
    if (one === undefined) skip('not_found')
    else if (one.operationId !== null && one.operationId === operationId) sorted.written.push(id)
    else if (!one.mayDecide) skip('forbidden')
    else if (one.status !== 'open') {
      const isTheirs = one.status === 'accepted' && one.decidedBy === writer.userId
      if (isTheirs && !(one.operationId !== null && undone.has(one.operationId)))
        sorted.before.push(id)
      else skip('decided')
    } else if ((at.get(placeOf(one))?.length ?? 0) > 1) skip('same_place')
    else {
      const stands = standsIn(one, pathOf) ?? undefined
      if (sameValue(stands, one.value ?? undefined)) sorted.same.push(one)
      else if (sameValue(stands, one.before ?? undefined)) sorted.toWrite.push(one)
      else skip('value_changed')
    }
  }
  return sorted
}

export async function acceptProposals(
  tx: ScopedDb,
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  { requestId, person, ids }: AcceptAsked,
): Promise<Accepted> {
  // before the request is looked for: what it did is told to nobody else
  if (person !== writer.userId) return { outcome: 'person_changed' }
  const { type } = grant
  const sourceRef = `${YESES}${type}`
  await keepUploads(tx, writer, ids, IMPORT_LIMITS.undoWaitMs)
  const { timeZone, done } = await claimRequest(tx, writer, requestId)
  if (done !== null && (done.kind !== 'bulk_edit' || done.sourceRef !== sourceRef))
    return { outcome: 'request_taken' }
  // before the records are locked: undoing begins with the operation as well
  const resumed =
    done === null ? null : await resumeOperation(tx, writer, done.operationId, 'bulk_edit')
  if (resumed?.ok === false) return { outcome: resumed.code }
  const clock = clockIn(timeZone)
  if (clock === null) return { outcome: 'time_zone_unknown' }

  const pathOf = pathsOf(waitingFields(writer, type))
  const found = await pending(tx, writer, grant, ids)
  const records = new Set([...found.values()].map(({ recordId }) => recordId))
  if (records.size > DECIDED_AT_ONCE.records) return { outcome: 'part_too_large' }
  // asked of each and not of its record: a record may come again, with another value, in a later part
  const operationId = done?.operationId ?? null
  const sorted = await sortedOut(tx, writer, { ids, found, operationId, pathOf })
  const { prepared, good, bad, refused } = await ready(tx, writer, type, sorted.toWrite, {
    clock,
    pathOf,
  })
  const touched = new Set([...(done?.records.keys() ?? []), ...prepared.ids])
  if (touched.size > MOST_BOUND) return { outcome: 'too_many_records' }
  const changed = new Set(prepared.ids)
  const toWrite = good.flatMap(({ id, recordId }) => (changed.has(recordId) ? [id] : []))
  const same = [...sorted.same, ...good.filter(({ recordId }) => !changed.has(recordId))].map(
    ({ id }) => id,
  )
  await stillOpen(tx, writer, grant, [...toWrite, ...same])

  let operation = resumed?.operation ?? null
  if (toWrite.length > 0) {
    operation ??= await openOperation(tx, writer, { kind: 'bulk_edit', requestId, sourceRef })
    await writeRows(tx, writer, operation, prepared)
    await close(tx, writer, toWrite, { status: 'accepted', operationId: operation.id })
  }
  await close(tx, writer, same, { status: 'accepted' })
  const why = new Map([...sorted.bad, ...bad].map((one) => [one.id, one]))
  return {
    ...{ outcome: 'accepted', operationId: operation?.id ?? null },
    written: [...sorted.written, ...toWrite],
    already: [...sorted.before, ...same],
    skipped: ids.flatMap((id) => why.get(id) ?? []),
    ...{ refused, misfits: prepared.misfits },
  }
}

export async function rejectProposals(
  tx: ScopedDb,
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  { person, ids, note }: RejectAsked,
): Promise<Rejected> {
  const { userId } = writer
  if (person !== userId) return { outcome: 'person_changed' }
  // only what the person is told of is locked: nobody waits for one who may not decide
  const told = await pending(tx, writer, grant, ids)
  await lockProposals(tx, writer, ofIds([...told.keys()]))
  const found = await pending(tx, writer, grant, ids)
  const codeOf = (id: string): 'not_found' | 'forbidden' | 'decided' | null => {
    const one = found.get(id)
    if (one === undefined) return 'not_found'
    if (!one.mayDecide) return 'forbidden'
    if (one.status === 'open' || (one.status === 'rejected' && one.decidedBy === userId))
      return null
    return 'decided'
  }
  const rejected = ids.filter((id) => codeOf(id) === null)
  const open = rejected.filter((id) => found.get(id)?.status === 'open')
  await close(tx, writer, open, { status: 'rejected', note })
  return {
    ...{ outcome: 'rejected', rejected },
    skipped: ids.flatMap((id) => {
      const code = codeOf(id)
      return code === null ? [] : [{ id, code }]
    }),
  }
}
