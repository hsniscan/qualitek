/**
 * The statements behind match-records.ts (decision 0027 §11). Whoever sees a record is asked only of the few that have
 * the number or one like it: what the first statement gives never leaves the engine before `seenAmong` has been asked.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { coversRow } from '../../access/row-filter.ts'
import { both, either, existing, filterColumns, inProject } from '../../access/sql-parts.ts'
import type { Condition, Fragment } from '../../access/sql-parts.ts'
import { BARE } from '../model/alike.ts'
import type { AskedEnds, Ends } from '../model/alike.ts'
import type { RecordReader } from './load.ts'
import { toldKeys } from './old-keys.ts'
import { foldedKey } from './search-sql.ts'

export interface Stored {
  readonly id: string
  /** Folded, as numbers are compared. */
  readonly key: string
}

const bare = (end: Fragment): Fragment => sql`translate(${end}, ${sql.lit(BARE)}, '')`
const digitsOf = (end: Fragment): Fragment =>
  sql`regexp_replace(${end}, ${sql.lit('^[^0-9]+')}, '')`

/** The twin of `endsAs` (model/alike.ts). */
export function endsInSql(key: Fragment, ends: Ends, as: Ends): Fragment {
  const end = (place: number, isDigits: boolean): Fragment => {
    const whole = bare(sql`split_part(${key}, '|', ${sql.lit(place)})`)
    return isDigits ? digitsOf(whole) : whole
  }
  const both = [...(ends.first ? [end(1, as.first)] : []), ...(ends.last ? [end(-1, as.last)] : [])]
  return sql.join(both, sql` || '|' || `)
}

export interface NumbersAsked {
  /** Whole keys, folded. */
  readonly keys: readonly string[]
  readonly ends: Ends
  readonly alike: readonly AskedEnds[]
}

/** The records of the type with one of the keys, or with one that may be alike; whoever sees them. */
export async function storedLike(
  tx: ScopedDb,
  { at }: RecordReader,
  type: string,
  { keys, ends, alike }: NumbersAsked,
): Promise<readonly Stored[]> {
  const key = sql.ref('r.key_match')
  const groups = Map.groupBy(alike, ({ as }) => `${String(as.first)} ${String(as.last)}`)
  const isAlike = [...groups.values()].flatMap((all): readonly Condition[] => {
    const [first] = all
    if (first === undefined || (!ends.first && !ends.last)) return []
    const names = [...new Set(all.flatMap((one) => one.names))]
    return [sql<boolean>`${endsInSql(key, ends, first.as)} = any (${names}::text[])`]
  })
  const isWhole = sql<boolean>`${key} = any (${keys}::text[])`
  const { rows } = await sql<Stored>`
    select r.id, ${key} as key from record r
     where ${both(existing('r', type, at), either([isWhole, ...isAlike]))}`.execute(tx)
  return rows
}

/** Those of the records the person sees, with their keys as they are stored: id -> key. */
export async function seenAmong(
  tx: ScopedDb,
  { at }: RecordReader,
  grant: RecordGrant<'read'>,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (ids.length === 0) return new Map()
  const { rows } = await sql<Stored>`
    with f as materialized (
      select ${filterColumns('r')}, r.key from record r
       where r.id = any (${ids}::uuid[]) and ${existing('r', grant.type, at)})
    select f.id, f.key from f where ${coversRow(grant, 'f', at)}`.execute(tx)
  return new Map(rows.map(({ id, key }) => [id, key]))
}

/**
 * Of the records the person sees those that had one of the keys before: the key, folded -> the records. Not by a key
 * with a company in it the person is not told of: that the record was theirs is what the answer would say.
 */
export async function onceStoredAs(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  keys: readonly string[],
): Promise<ReadonlyMap<string, readonly Stored[]>> {
  if (reader.models.types.get(grant.type)?.keyHistory !== true || keys.length === 0)
    return new Map()
  const { at } = reader
  const { rows } = await sql<Stored & { readonly old: string; readonly raw: string }>`
    with h as materialized (
      select distinct h.record_id, h.old_key, ${foldedKey(sql`h.old_key`)} as old
        from record_key_history h
       where ${inProject('h', at)} and ${foldedKey(sql`h.old_key`)} = any (${keys}::text[])),
    f as materialized (
      select ${filterColumns('r')}, r.key, h.old, h.old_key as raw from h join record r on r.id = h.record_id
       where ${existing('r', grant.type, at)})
    select f.id, f.key, f.old, f.raw from f where ${coversRow(grant, 'f', at)} order by f.key, f.id`.execute(
    tx,
  )
  const raw = rows.map((row) => row.raw)
  const told = await toldKeys(tx, reader, grant, raw)
  const known = rows.filter((_row, n) => told[n]?.every((part) => typeof part === 'string'))
  return Map.groupBy(known, ({ old }) => old)
}
