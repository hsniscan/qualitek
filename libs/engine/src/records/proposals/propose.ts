/**
 * Values that begin to wait for a yes (decision 0034 §7), in the transaction that writes the rest of their request and
 * after it: both are there, or neither. The record is locked by then, so nobody of the same side asks at the same place
 * meanwhile.
 */
import { createHash } from 'node:crypto'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import { restarting } from '../write/restart.ts'
import { inPieces, json, rowsAs } from '../write/unnest.ts'
import type { RecordWriter } from '../write/writer.ts'
import { lockProposals, withdrawOpen } from './close.ts'
import { isWaiting, openOfSide, openProposals } from './open.ts'
import type { AskedValue } from './split.ts'

export interface AskedOfRecord extends AskedValue {
  readonly recordId: string
}

/** What was asked for, as whoever asked is told. */
export interface Proposed {
  readonly id: string
  readonly recordId: string
  readonly path: string
  /** False: the same side waited for the same value already, and there is no second one. */
  readonly isNew: boolean
}

/** A place where what the side waited for is taken back (gives-way.ts). */
export interface TakenBack {
  readonly recordId: string
  readonly path: string
}

export interface ProposeRequest {
  readonly asks: readonly AskedOfRecord[]
  readonly back: readonly TakenBack[]
  /** Of the client, or the part of an upload: the same request again makes the same ids (proposalId). */
  readonly request: string
  readonly runId: string | null
  /** The operation that wrote the rest of the request, if there was one; an upload says it by itself. */
  readonly operationId: string | null
}

const PROPOSED_AT_ONCE = 2000

/** One request asks once at a place: its answer that was lost is found again by it. */
export function proposalId(
  { at, userId }: Pick<RecordWriter, 'at' | 'userId'>,
  request: string,
  { recordId, path }: Pick<AskedOfRecord, 'recordId' | 'path'>,
): string {
  const of = JSON.stringify([at.projectId, userId, request, recordId, path])
  const hex = createHash('sha256').update(of).digest('hex')
  // the form of an id that is made of something else (RFC 9562, version 8)
  return [
    ...[hex.slice(0, 8), hex.slice(8, 12), `8${hex.slice(13, 16)}`, `a${hex.slice(17, 20)}`],
    hex.slice(20, 32),
  ].join('-')
}

export interface Asked {
  readonly proposed: readonly Proposed[]
  /** Only when there is any: what was taken back with nothing asked for in its place. */
  readonly withdrawn?: readonly TakenBack[]
  /** Only when there is any: how many gave way to another value that was asked for. */
  readonly replaced?: number
}

/** What waits already stays, another value of the same side goes, and the new ones are written. */
export async function propose(
  tx: ScopedDb,
  writer: RecordWriter,
  { asks, back, request, runId, operationId }: ProposeRequest,
): Promise<Asked> {
  if (asks.length === 0 && back.length === 0) return { proposed: [] }
  const { at, userId, partyId } = writer
  const records = [...new Set([...asks, ...back].map(({ recordId }) => recordId))]
  const paths = [...new Set([...asks, ...back].map(({ path }) => path))]
  await lockProposals(
    tx,
    writer,
    sql<boolean>`${openOfSide(writer, records)} and v.path = any (${paths}::text[])`,
  )
  const open = await openProposals(tx, writer, records, { leavingToo: true })
  const all = asks.map((one) => {
    const there = open.get(one.recordId)?.get(one.path)
    const waits = isWaiting(there, one)
    return { ...one, there, waits }
  })
  const fresh = all.filter(({ waits }) => !waits)
  const gone = back.flatMap(({ recordId, path }) => {
    const there = open.get(recordId)?.get(path)
    return there === undefined ? [] : [{ recordId, path, id: there.id }]
  })
  const others = fresh.flatMap(({ there }) => there ?? [])
  const old = [...others.map(({ id }) => id), ...gone.map(({ id }) => id)]
  // in a statement of its own: the index lets one of a side wait at a place
  if (old.length > 0) await withdrawOpen(tx, writer, sql<boolean>`v.id = any (${old}::uuid[])`)
  for (const some of inPieces(fresh, PROPOSED_AT_ONCE))
    await restarting(() =>
      sql`
        insert into value_proposal (id, account_id, project_id, run_id, source_operation_id, record_type, record_id,
                                    record_seq, path, before, value, party_id, owner_party_id, created_by)
        select u.id, ${at.accountId}::uuid, ${at.projectId}::uuid, ${runId}::uuid, ${operationId}::uuid, r.type, r.id,
               coalesce((select c.seq from record_change c where c.record_id = r.id and ${inProject('c', at)}
                          order by c.seq desc limit 1), 0),
               u.path, u.before::jsonb, u.value::jsonb, ${partyId}::uuid, r.party_id, ${userId}::uuid
          from ${rowsAs(some, [
            { name: 'id', type: 'uuid', of: (one) => proposalId(writer, request, one) },
            { name: 'record_id', type: 'uuid', of: ({ recordId }) => recordId },
            { name: 'path', type: 'text', of: ({ path }) => path },
            { name: 'before', type: 'text', of: ({ before }) => json(before) },
            { name: 'value', type: 'text', of: ({ value }) => json(value) },
          ])}
          join record r on r.id = u.record_id and ${inProject('r', at)}`.execute(tx),
    )
  const proposed = all.map(({ recordId, path, there, waits }) => ({
    id: waits && there ? there.id : proposalId(writer, request, { recordId, path }),
    ...{ recordId, path, isNew: !waits },
  }))
  const withdrawn = gone.map(({ recordId, path }) => ({ recordId, path }))
  // one of an upload that is being undone is taken back by that
  const replaced = others.filter(({ isLeaving }) => !isLeaving).length
  return {
    ...{ proposed, ...(withdrawn.length > 0 && { withdrawn }) },
    ...(replaced > 0 && { replaced }),
  }
}

/**
 * What the request asked for when it came before, whatever became of it since. A request that wrote a record as well is
 * found by its operation, one that only asked by the ids it makes at these places.
 */
export async function proposedBefore(
  tx: ScopedDb,
  writer: RecordWriter,
  which:
    | { readonly operationId: string }
    | {
        readonly request: string
        readonly places: readonly Pick<AskedOfRecord, 'recordId' | 'path'>[]
      },
): Promise<readonly Proposed[]> {
  const { at, userId } = writer
  const isOf =
    'operationId' in which
      ? sql<boolean>`v.source_operation_id = ${which.operationId}::uuid`
      : sql<boolean>`v.id = any (${which.places.map((one) =>
          proposalId(writer, which.request, one),
        )}::uuid[])`
  const { rows } = await sql<Omit<Proposed, 'isNew'>>`
    select v.id, v.record_id as "recordId", v.path from value_proposal v
     where ${inProject('v', at)} and v.created_by = ${userId}::uuid and ${isOf}
     order by v.record_id, v.path`.execute(tx)
  return rows.map((one) => ({ ...one, isNew: true }))
}
