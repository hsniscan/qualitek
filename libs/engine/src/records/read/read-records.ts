/**
 * Records by their ids, as one person may see them (decision 0019 §1, §7). The single record, the page of a list and
 * the answer of a write all come from here: what one of them leaves out, no other gives.
 *
 * A raw row stays inside: the rows are marked by the filter of the person's grant (marked-rows.ts), who is named in them
 * is translated (people-of-records.ts), and what comes out is what the projection lets through (access/project.ts).
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { seesOtherParties, tellPeople } from '../../access/people-of-records.ts'
import type { PersonAsked } from '../../access/people-of-records.ts'
import { createProjector } from '../../access/project.ts'
import type { RowValues } from '../../access/project.ts'
import { inProject } from '../../access/sql-parts.ts'
import { Told } from '../../access/told.ts'
import { loadRecords } from './load.ts'
import type { MarkedRecord, RecordReader } from './load.ts'
import { partiesInKey, shownKey, shownOldKey } from './names.ts'
import type { OldKey } from './names.ts'
import { partiesBy } from './parties.ts'
import { partiesInLinks, shapeValues } from './shape.ts'
import { recordValues } from './values.ts'
import type { Tell } from './values.ts'
import { wantedFields } from './wanted.ts'
import type { ReadFields } from './wanted.ts'

export type { RecordReader } from './load.ts'

export interface ReadRecord {
  readonly id: string
  readonly version: number
  /** Null: records of the type have no key, and are not called by their id. */
  readonly key: string | null
  /** Every field that was asked for and is seen, null when it is empty; one that is not seen is not there. */
  readonly values: RowValues
  /** Fields left out on this record only, because records of others are in them too. */
  readonly closed: readonly string[]
}

export interface SingleRecord extends ReadRecord {
  /** The keys it had before, the newest first; only of a type that shows them (key_history). */
  readonly previousKeys?: readonly OldKey[]
}

/** Who and which parties the values name: they are made once only to find that out. */
function askedIn(
  { models }: RecordReader,
  loaded: readonly MarkedRecord[],
): { readonly people: ReadonlyMap<string, PersonAsked>; readonly parties: ReadonlySet<string> } {
  const people = new Map<string, PersonAsked>()
  const parties = new Set<string>()
  const tell: Tell = {
    person: (userId, did, { id: recordId, type, opened_for }) => {
      const asked = { userId, did, recordId, type, openedFor: opened_for }
      people.set(askedName(asked), asked)
      return null
    },
    party: (id) => {
      parties.add(id)
      return null
    },
  }
  for (const { record } of loaded) recordValues(record, { models, tell })
  return { people, parties }
}

const askedName = ({ userId, did, recordId }: Omit<PersonAsked, 'type' | 'openedFor'>): string =>
  [userId, did, recordId].join(' ')

/** What stands in the place of the ids. */
async function teller(
  tx: ScopedDb,
  reader: RecordReader,
  loaded: readonly MarkedRecord[],
): Promise<Tell> {
  const { people, parties } = askedIn(reader, loaded)
  const told = await tellPeople(tx, reader, [...people.values()], reader.at)
  const named = await partiesBy(tx, 'id', [...parties], reader.at)
  return {
    person: (userId, did, { id: recordId }) => {
      const asked = people.get(askedName({ userId, did, recordId }))
      return (asked === undefined ? null : told.get(asked)) ?? null
    },
    party: (id) => {
      const party = named.get(id)
      return party === undefined ? null : new Told({ id, name: party.name })
    },
  }
}

/**
 * Those of the records that the grant covers, each once and in the order of `ids`; one that is not seen, not there or
 * of another type is left out and nobody is told why. `fields`: paths of a view; whoever takes them from a request asks
 * queryPath first, since a path nobody knows is an error here and one the person does not see is just not in the answer.
 */
export async function readRecords(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  ids: readonly string[],
  fields: ReadFields = 'all',
): Promise<readonly ReadRecord[]> {
  const { access, models, at } = reader
  const { type } = grant
  const wanted = wantedFields(access, grant, fields)
  const loaded = await loadRecords(tx, reader, grant, { ids, wanted })
  if (loaded.length === 0) return []
  const tell = await teller(tx, reader, loaded)
  const project = createProjector(access, grant)
  const projected = loaded.flatMap(({ record, marks }) => {
    const { id, version, key } = record.stored
    return (
      project({ id, version, key, values: recordValues(record, { models, tell }) }, marks) ?? []
    )
  })
  const inKeys = projected.flatMap(({ key, values }) => [
    ...partiesInKey(key),
    ...partiesInLinks(reader, type, values),
  ])
  const parties = await partiesBy(tx, 'key', inKeys, at)
  return projected.map(({ key, values, ...rest }) => ({
    ...rest,
    key: shownKey(models.types.get(type), key, parties),
    values: shapeValues(reader, type, values, parties),
  }))
}

/** The earlier keys of a record, the newest first, each once and without the one it has now. */
async function previousKeys(
  tx: ScopedDb,
  { access, at }: RecordReader,
  grant: RecordGrant<'read'>,
  id: string,
): Promise<readonly OldKey[]> {
  const { rows } = await sql<{ old_key: string }>`
    select h.old_key from record_key_history h join record r on r.id = h.record_id
     where h.record_id = ${id}::uuid and ${inProject('h', at)} and h.old_key <> r.key
     group by h.old_key order by max(h.changed_at) desc, max(h.id::text) desc`.execute(tx)
  const keys = rows.map(({ old_key }) => old_key)
  const parties = await partiesBy(tx, 'key', keys.flatMap(partiesInKey), at)
  const seesAll = seesOtherParties(access, grant.type)
  const isTold = (partyId: string): boolean =>
    seesAll || grant.permits.some((permit) => permit.partyId === partyId)
  return keys.map((key) => shownOldKey(key, parties, isTold))
}

/** One record with every field; null when the person does not see it or there is none. */
export async function readRecord(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  id: string,
): Promise<SingleRecord | null> {
  const [record] = await readRecords(tx, reader, grant, [id])
  if (record === undefined) return null
  const hasHistory = reader.models.types.get(grant.type)?.keyHistory === true
  return hasHistory
    ? { ...record, previousKeys: await previousKeys(tx, reader, grant, id) }
    : record
}
