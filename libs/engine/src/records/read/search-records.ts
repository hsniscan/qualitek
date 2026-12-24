/**
 * Looking a number up among the records of every type (decision 0019 §1, "Numara araması"). "W01" stands in the number of
 * thousands, and a page of them is near the beginning for whoever sees a good part of the project: so the first records
 * of each type are read in the order they are shown in (firstSeen). When a page is not among them, all that have the
 * text in their number are found, and only of them it is asked whether the person sees them.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { coversRow, rowFilter } from '../../access/row-filter.ts'
import {
  ALWAYS,
  both,
  either,
  filterColumns,
  inProject,
  inSet,
  isLive,
  NEVER,
} from '../../access/sql-parts.ts'
import type { Condition, Fragment, InProject } from '../../access/sql-parts.ts'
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
/** So many records of each type are read in the order of their numbers, in the hope that a page is among them. */
export const READ_IN_ORDER = 1000

type Grants = readonly RecordGrant<'read'>[]

interface Row {
  readonly id: string
  readonly type: string
  readonly key: string
}

/** What the text is looked for in, of the types of the grants. */
interface Search {
  /** Of the record `r`: the text is the whole of its number, or it is found by it. */
  readonly isWhole: Condition
  readonly isFound: Condition
  /** The same of an earlier number `h`. */
  readonly wasWhole: Condition
  readonly wasFound: Condition
  /** Whether the record `r` is also found by the numbers it had. */
  readonly withHistory: Condition
}

const isShort = (text: string): boolean => Array.from(lookedFor(text)).length < SHORTEST_PART

function searchFor({ models }: RecordReader, grants: Grants, text: string): Search {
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
  // an earlier key is looked through in one way, whatever the type: this one asks nothing of it
  const before = alike[0]?.search
  const isWhole = today(({ whole }) => whole)
  const wasWhole = before?.whole.before(sql`h.old_key`) ?? NEVER
  return {
    ...{ isWhole, wasWhole },
    isFound: isShort(text) ? isWhole : today((search) => search),
    wasFound: isShort(text) ? wasWhole : (before?.before(sql`h.old_key`) ?? NEVER),
    withHistory: isOf(all.filter(({ keyHistory }) => keyHistory)),
  }
}

/**
 * Every record with the text in its number, whoever sees it: a table `f` with the columns a row filter asks for.
 * `first`: only those that can come before the last of these, or in its place (firstSeen).
 */
function foundBy(
  { at }: RecordReader,
  { isWhole, isFound, wasWhole, wasFound, withHistory }: Search,
  first: readonly Row[] | null,
): Fragment {
  const isHere = both(inProject('r', at), isLive('r'))
  const wasHere = both(inProject('h', at), wasFound)
  const ids = first?.map(({ id }) => id) ?? []
  const upToLast = sql`select r.id from record r
    where ${both(isHere, withHistory)} and r.key <= ${first?.at(-1)?.key ?? ''}`
  const [isAsked, wasAsked, isNear] =
    first === null
      ? [isFound, wasHere, ALWAYS]
      : [
          either([isWhole, sql<boolean>`r.id = any (${ids}::uuid[])`]),
          both(wasHere, either([wasWhole, inSet(sql`h.record_id`, upToLast)])),
          // few, and read by their ids: neither of the two that look for them has to wait for the other
          sql<boolean>`r.id = any (array(
            select r.id from record r where ${both(isHere, isWhole)}
            union all select h.record_id from h union all select unnest(${ids}::uuid[])))`,
        ]
  const wasOneOf = (some: Fragment): Condition => both(withHistory, inSet(sql`r.id`, some))
  return sql`h as materialized (
      select h.record_id, bool_or(${wasWhole}) as is_whole from record_key_history h
       where ${wasAsked} group by h.record_id),
    f as materialized (
      select ${filterColumns('r')}, r.key,
             (${isWhole} or ${wasOneOf(sql`select h.record_id from h where h.is_whole`)}) as is_whole
        from record r
       where ${both(isHere, isNear, either([isAsked, wasOneOf(sql`select h.record_id from h`)]))})`
}

const IN_ORDER = sql`order by f.is_whole desc, f.key, f.id`
const ROW = sql`json_build_object('id', f.id, 'type', f.type, 'key', f.key)`

/** Whether the person sees the found record `f`, asked of one after the other. */
const seesInTurn = (grants: Grants, at: InProject): Condition =>
  sql<boolean>`case f.type ${sql.join(
    grants.map((grant) => sql`when ${grant.type} then ${coversRow(grant, 'f', at)}`),
    sql` `,
  )} end`

/**
 * The first `many` the person sees with the text in the number of today, in the order of their numbers; null when they
 * do not stand near enough to the beginning. How far is read does not depend on how many have the text: the time would
 * say it to a person who sees none of them.
 */
async function firstSeen(
  tx: ScopedDb,
  { at }: RecordReader,
  grants: Grants,
  { isFound }: Search,
  many: number,
): Promise<readonly Row[] | null> {
  // of a type that is not read to its end nothing is known after the last record read
  const known = sql`select min(last.key) from (
    select max(n.key) as key from near n group by n.type having count(*) = ${READ_IN_ORDER}) last`
  const { rows } = await sql<Row>`
    with near as materialized (
      select r.* from unnest(${grants.map(({ type }) => type)}::text[]) t (type) cross join lateral (
        select ${filterColumns('r')}, r.key, r.key_match from record r
         where ${both(inProject('r', at), isLive('r'))} and r.type = t.type
         order by r.key limit ${READ_IN_ORDER}) r),
    f as materialized (
      select r.* from near r where ${isFound} and r.key <= coalesce((${known}), r.key))
    select f.id, f.type, f.key from f where ${seesInTurn(grants, at)}
     order by f.key, f.id limit ${many}`.execute(tx)
  return rows.length < many ? null : rows
}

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
  const asAWhole = either(grants.map((grant) => rowFilter(grant, at).covers('f')))
  // of a person who sees few of many: those left out by the first would look like records that are not there. The case
  // keeps the database from working out what the person sees where nobody needs it
  const { rows } = await sql<{ rows: readonly Row[] }>`
    with ${found}
    select case when cardinality(t.rows) = ${many} or t.found <= ${ASKED_IN_TURN} then t.rows
                else array(select ${ROW} from f where ${asAWhole} ${IN_ORDER} limit ${many}) end as rows
      from (select (select count(*) from f) as found,
                   array(select ${ROW} from (select * from f ${IN_ORDER} limit ${ASKED_IN_TURN}) f
                          where ${seesInTurn(grants, at)} ${IN_ORDER} limit ${many}) as rows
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
  const search = searchFor(reader, numbered, text)
  const first = isShort(text) ? null : await firstSeen(tx, reader, numbered, search, limit + 1)
  const rows = await seenRows(tx, reader, numbered, foundBy(reader, search, first), limit + 1)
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
