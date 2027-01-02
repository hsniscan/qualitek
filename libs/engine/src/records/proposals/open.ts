/** What waits for a yes already, of one side: a company, or whoever works for none (decision 0034 §7). */
import type { JsonValue } from '@qualitek/definition'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import type { Condition, InProject } from '../../access/sql-parts.ts'
import { sameValue } from '../model/values.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { AskedValue } from './split.ts'

type Side = Pick<RecordWriter, 'at' | 'userId' | 'partyId'>

export interface PlaceOpen {
  readonly id: string
  readonly before: JsonValue | null
  readonly value: JsonValue | null
  /** Of an upload that is being undone (stillAsked). */
  readonly isLeaving: boolean
  /** Who asked for it, and for which company that day. */
  readonly askedBy: string
  readonly partyId: string | null
  /** The upload it came with; null: it was asked for in the table. */
  readonly runId: string | null
}
/** Record -> place -> what waits there. */
export type OpenProposals = ReadonlyMap<string, ReadonlyMap<string, PlaceOpen>>
export const NOTHING_OPEN: ReadonlyMap<string, PlaceOpen> = new Map()

/** As the index that lets one of a side wait at a place (0050): what another side has asked for is never told here. */
export const openOfSide = (
  { at, userId, partyId }: Side,
  recordIds: readonly string[],
): Condition => sql<boolean>`
  ${inProject('v', at)} and v.status = 'open' and v.record_id = any (${recordIds}::uuid[])
    and coalesce(v.party_id, v.created_by) = ${partyId ?? userId}::uuid`

/**
 * Not one of an upload that is being undone: those are taken back part by part, and from its first step on nobody is
 * told of them, asks with them or says yes to them. `v` is the proposal.
 */
export const stillAsked = (at: InProject): Condition => sql<boolean>`
  (v.status <> 'open' or v.run_id is null or v.run_id <> all (array(
    select i.id from import_run i where ${inProject('i', at)} and i.status = 'undoing')))`

/** `leavingToo`: with those `stillAsked` leaves out, which keep the place until they are closed. */
export async function openProposals(
  tx: ScopedDb,
  side: Side,
  recordIds: readonly string[],
  { leavingToo = false }: { readonly leavingToo?: boolean } = {},
): Promise<OpenProposals> {
  if (recordIds.length === 0) return new Map()
  const { rows } = await sql<PlaceOpen & { readonly recordId: string; readonly path: string }>`
    select v.id, v.record_id as "recordId", v.path, v.before, v.value, not ${stillAsked(side.at)} as "isLeaving",
           v.created_by as "askedBy", v.party_id as "partyId", v.run_id as "runId"
      from value_proposal v
     where ${openOfSide(side, recordIds)} and (${leavingToo} or ${stillAsked(side.at)})`.execute(tx)
  return new Map(
    [...Map.groupBy(rows, ({ recordId }) => recordId)].map(([id, all]) => [
      id,
      new Map(all.map(({ path, ...one }) => [path, one])),
    ]),
  )
}

/** The same is asked for already, and of what stands there today: once more would only be a second row. */
export const isWaiting = (
  open: PlaceOpen | undefined,
  { before, value }: Pick<AskedValue, 'before' | 'value'>,
): boolean =>
  open?.isLeaving === false &&
  sameValue(open.before ?? undefined, before ?? undefined) &&
  sameValue(open.value ?? undefined, value ?? undefined)
