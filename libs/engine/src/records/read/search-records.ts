/**
 * Looking a number up among the records of every type (decision 0019 §1, "Numara araması"). The records that have the
 * text in their number are found first, and only of them it is asked whether the person sees them, one after the other
 * in the order they are shown in and only as far as a page goes: "W01" stands in the number of thousands.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { coversRow, rowFilter } from '../../access/row-filter.ts'
import {
  both,
  either,
  filterColumns,
  inProject,
  inSet,
  isLive,
  NEVER,
} from '../../access/sql-parts.ts'
import type { Condition, Fragment } from '../../access/sql-parts.ts'
import type { RecordModel } from '../model/types.ts'
import type { RecordReader } from './load.ts'
import { partiesInKey, shownKey } from './names.ts'
import type { OldKey } from './names.ts'
import { oldKeysFound } from './old-keys.ts'
import { partiesBy } from './parties.ts'
import { keySearch, lookedFor, namesParty } from './search-sql.ts'
import type { KeySearch, NumberSearch } from './search-sql.ts'

export interface SearchRequest {
  readonly text: string
  readonly limit: number
}

export interface FoundRecord {
  readonly type: string
  readonly id: string
  readonly key: string
  /** The earlier key it was found by, when today's has not the text. */
  readonly oldKey?: OldKey
}

export interface FoundRecords {
  readonly rows: readonly FoundRecord[]
  readonly hasMore: boolean
}

/** A shorter text stands in every other number: only the whole of one is looked for. */
const SHORTEST_PART = 3
/** So many of those found are asked for one after the other; then what the person sees is worked out as a whole. */
export const ASKED_IN_TURN = 5000

type Grants = readonly RecordGrant<'read'>[]

interface Row {
  readonly id: string
  readonly type: string
  readonly key: string
}

/** Every record with the text in its number, whoever sees it: a table `f` with the columns a row filter asks for. */
function foundBy({ models, at }: RecordReader, grants: Grants, text: string): Fragment {
  const isShort = Array.from(lookedFor(text)).length < SHORTEST_PART
  const all = grants.flatMap(({ type }) => models.types.get(type) ?? [])
  const isOf = (some: readonly RecordModel[]): Condition =>
    sql<boolean>`r.type = any (${some.map(({ id }) => id)}::text[])`
  // types whose numbers are looked through in the same way are asked for together
  const alike = [...Map.groupBy(all, (model) => namesParty(models, model)).values()].flatMap(
    (some) => {
      const search = keySearch(models, some[0]?.id ?? '', text)
      return search === null ? [] : [{ types: isOf(some), search }]
    },
  )
  const today = (part: (search: NumberSearch) => KeySearch): Condition =>
    either(alike.map(({ types, search }) => both(types, part(search).now('r'))))
  const isWhole = today(({ whole }) => whole)
  const isFound = isShort ? isWhole : today((search) => search)
  // an earlier key is looked through in one way, whatever the type: this one asks nothing of it
  const before = alike[0]?.search
  const [wasWhole, wasFound] = [before?.whole, isShort ? before?.whole : before].map(
    (search) => search?.before(sql`h.old_key`) ?? NEVER,
  )
  const withHistory = isOf(all.filter(({ keyHistory }) => keyHistory))
  return sql`h as materialized (
      select h.record_id, bool_or(${wasWhole ?? NEVER}) as is_whole from record_key_history h
       where ${both(inProject('h', at), wasFound ?? NEVER)} group by h.record_id),
    f as materialized (
      select ${filterColumns('r')}, r.key,
             (${isWhole} or ${both(withHistory, inSet(sql`r.id`, sql`select h.record_id from h where h.is_whole`))})
               as is_whole
        from record r
       where ${both(
         inProject('r', at),
         isLive('r'),
         either([isFound, both(withHistory, inSet(sql`r.id`, sql`select h.record_id from h`))]),
       )})`
}

const IN_ORDER = sql`order by f.is_whole desc, f.key, f.id`
const ROW = sql`json_build_object('id', f.id, 'type', f.type, 'key', f.key)`

/**
 * The first `many` of those found that the person sees. How many were found is told to nobody, not even to whoever calls
 * this: it says that there are records the person does not see.
 */
async function seenRows(
  tx: ScopedDb,
  { at }: RecordReader,
  grants: Grants,
  found: Fragment,
  many: number,
): Promise<readonly Row[]> {
  const inTurn = sql.join(
    grants.map((grant) => sql`when ${grant.type} then ${coversRow(grant, 'f', at)}`),
    sql` `,
  )
  const asAWhole = either(grants.map((grant) => rowFilter(grant, at).covers('f')))
  // of a person who sees few of many: those left out by the first would look like records that are not there. The case
  // keeps the database from working out what the person sees where nobody needs it
  const { rows } = await sql<{ rows: readonly Row[] }>`
    with ${found}
    select case when cardinality(t.rows) = ${many} or t.found <= ${ASKED_IN_TURN} then t.rows
                else array(select ${ROW} from f where ${asAWhole} ${IN_ORDER} limit ${many}) end as rows
      from (select (select count(*) from f) as found,
                   array(select ${ROW} from (select * from f ${IN_ORDER} limit ${ASKED_IN_TURN}) f
                          where case f.type ${inTurn} end ${IN_ORDER} limit ${many}) as rows
             offset 0) t`.execute(tx)
  return rows[0]?.rows ?? []
}

/** `grants`: of every type the person reads (readGrants). A record without a number is found by none. */
export async function searchRecords(
  tx: ScopedDb,
  reader: RecordReader,
  grants: Grants,
  { text, limit }: SearchRequest,
): Promise<FoundRecords> {
  const { models, at } = reader
  const numbered = grants.filter(({ type }) => (models.types.get(type)?.key.length ?? 0) > 0)
  if (numbered.length === 0 || lookedFor(text) === '') return { rows: [], hasMore: false }
  const found = foundBy(reader, numbered, text)
  const rows = await seenRows(tx, reader, numbered, found, limit + 1)
  const page = rows.slice(0, limit)
  const parties = await partiesBy(
    tx,
    'key',
    page.flatMap(({ key }) => partiesInKey(key)),
    at,
  )
  const earlier = new Map<string, OldKey>()
  for (const grant of numbered) {
    const ids = page.filter(({ type }) => type === grant.type).map(({ id }) => id)
    const search = keySearch(models, grant.type, text)
    if (search === null) continue
    for (const [id, key] of await oldKeysFound(tx, reader, grant, ids, search)) earlier.set(id, key)
  }
  return {
    rows: page.map(({ id, type, key }) => {
      const oldKey = earlier.get(id)
      const name = shownKey(models.types.get(type), key, parties) ?? ''
      return { type, id, key: name, ...(oldKey === undefined ? {} : { oldKey }) }
    }),
    hasMore: rows.length > page.length,
  }
}
