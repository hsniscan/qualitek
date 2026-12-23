/** The keys records had before, as one person is told of them (decision 0019 §1, §3). */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { seesOtherParties } from '../../access/people-of-records.ts'
import { inProject } from '../../access/sql-parts.ts'
import type { RecordReader } from './load.ts'
import { partiesInKey, shownOldKey } from './names.ts'
import type { OldKey } from './names.ts'
import { partiesBy } from './parties.ts'
import type { KeySearch } from './search-sql.ts'

/** Keys as they are stored to keys as they are told, in the same order. */
async function toldKeys(
  tx: ScopedDb,
  { access, at }: RecordReader,
  grant: RecordGrant<'read'>,
  keys: readonly string[],
): Promise<readonly OldKey[]> {
  const parties = await partiesBy(tx, 'key', keys.flatMap(partiesInKey), at)
  const seesAll = seesOtherParties(access, grant.type)
  const isTold = (partyId: string): boolean =>
    seesAll || grant.permits.some((permit) => permit.partyId === partyId)
  return keys.map((key) => shownOldKey(key, parties, isTold))
}

const isSame = (a: OldKey, b: OldKey | undefined): boolean =>
  JSON.stringify(a) === JSON.stringify(b)

/**
 * The earlier keys of a record, the newest first, each once and without the one it has now. Two companies that are not
 * told, one after the other, are one line: from how many the record went on is not told either.
 */
export async function previousKeys(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  id: string,
): Promise<readonly OldKey[]> {
  const { rows } = await sql<{ old_key: string }>`
    select h.old_key from record_key_history h join record r on r.id = h.record_id
     where h.record_id = ${id}::uuid and ${inProject('h', reader.at)} and h.old_key <> r.key
     group by h.old_key order by max(h.changed_at) desc, max(h.id::text) desc`.execute(tx)
  const keys = rows.map(({ old_key }) => old_key)
  const told = await toldKeys(tx, reader, grant, keys)
  return told.filter((key, n) => n === 0 || !isSame(key, told[n - 1]))
}

/**
 * Record -> the newest earlier key that has the text in it, of those whose key of today has not. `ids`: records the
 * person has been given. For a type that shows no earlier keys no statement is sent.
 */
export async function oldKeysFound(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  ids: readonly string[],
  { now, before }: KeySearch,
): Promise<ReadonlyMap<string, OldKey>> {
  const hasHistory = reader.models.types.get(grant.type)?.keyHistory === true
  if (!hasHistory || ids.length === 0) return new Map()
  const { rows } = await sql<{ record_id: string; old_key: string }>`
    select distinct on (h.record_id) h.record_id, h.old_key
      from record_key_history h join record r on r.id = h.record_id
     where h.record_id = any (${ids}::uuid[]) and ${inProject('h', reader.at)}
       and not ${now('r')} and ${before(sql`h.old_key`)}
     order by h.record_id, h.changed_at desc, h.id desc`.execute(tx)
  const keys = await toldKeys(
    tx,
    reader,
    grant,
    rows.map(({ old_key }) => old_key),
  )
  return new Map(rows.map(({ record_id }, n) => [record_id, keys[n] ?? []]))
}
