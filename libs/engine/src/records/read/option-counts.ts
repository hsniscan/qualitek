/**
 * In how many records an option of a list is written (decision 0031, "6b-4'ün tarifi"), and in how many rows of a rule
 * table (decision 180). As filled-counts.ts, and for the same reason: asked about the whole project by whoever may change
 * the roles, whatever they may read, and nothing but the numbers is told.
 */
import { sql } from '@qualitek/db/query'
import type { RawBuilder, ScopedDb } from '@qualitek/db/query'
import type { OptionField } from '../../tables/option-fields.ts'

/** A name in SQL is cut after this many letters (filled-counts.ts). */
const LONGEST_NAME = 63

type Value = RawBuilder<unknown>

/** The options a value names: a field takes one of them or several. */
const optionsIn = (value: Value): Value => sql`jsonb_array_elements_text(
  case jsonb_typeof(${value}) when 'array' then ${value}
       when 'string' then jsonb_build_array(${value}) else '[]'::jsonb end)`

interface Asked {
  readonly projectId: string
  readonly type: string
  readonly options: readonly string[]
}

/** The values of these fields of a record in one array, and the records they are taken from. */
function valuesOf(fields: readonly OptionField[]): {
  readonly values: Value
  readonly from: Value
} {
  const heads = [...new Set(fields.map(({ field }) => field))]
  const isShort = heads.every((head) => head.length <= LONGEST_NAME)
  const columns = sql.join(heads.map((head) => sql`${sql.id(head)} jsonb`))
  const at = (head: string): Value =>
    isShort ? sql`x.${sql.id(head)}` : sql`(r.data -> ${head}::text)`
  const own = fields.filter(({ part }) => part === null).map(({ field }) => at(field))
  const inGroups = fields.flatMap(({ field, part }) => {
    if (part === null) return []
    const ofEach = `$.*.${JSON.stringify(part)}`
    return [sql`coalesce(jsonb_path_query_array(${at(field)}, ${ofEach}::jsonpath), '[]'::jsonb)`]
  })
  return {
    values: sql.join([sql`jsonb_build_array(${sql.join(own)})`, ...inGroups], sql.raw(' || ')),
    from: isShort
      ? sql`record r cross join lateral jsonb_to_record(r.data) as x(${columns})`
      : sql`record r`,
  }
}

const standing = ({ projectId, type }: Asked): Value =>
  sql`r.project_id = ${projectId}::uuid and r.type = ${type} and r.deleted_at is null`

/** Those of the options that stand in an array of values, each once. */
const namedIn = (values: Value, { options }: Asked): Value => sql`(
  select distinct e.id from jsonb_array_elements(${values}) as v(value)
    cross join lateral ${optionsIn(sql.raw('v.value'))} as e(id)
   where e.id = any(${options}::text[]))`

/**
 * Of fields that stand in the record itself. The records are put together by what they have before anything is taken
 * apart: few sets are different, and asked of each record it took four times as long (100,000 records).
 */
function countedTogether(asked: Asked, fields: readonly OptionField[]): Value {
  const { values, from } = valuesOf(fields)
  return sql`select o.id as option, sum(s.records)::int as records
    from (select ${values} as chosen, count(*) as records from ${from}
           where ${standing(asked)} group by 1) s
    cross join lateral ${namedIn(sql.raw('s.chosen'), asked)} o group by o.id`
}

/** Which record names which option, by the same fields. */
function inRecords(asked: Asked, fields: readonly OptionField[]): Value {
  const { values, from } = valuesOf(fields)
  return sql`select r.id as record, o.id as option from ${from}
    cross join lateral ${namedIn(values, asked)} o where ${standing(asked)}`
}

/** The same of what stands beside a link of the record, or in a row of a table of it. */
function besideRecords(asked: Asked, { in: where, field, part }: OptionField): Value {
  const isLink = where === 'link'
  const rows = isLink
    ? sql`from record_link p join record r on r.id = p.from_id and r.project_id = p.project_id`
    : sql`from record_row p join record r on r.id = p.record_id and r.project_id = p.project_id`
  const value = sql`(p.${sql.id(isLink ? 'through' : 'data')} -> ${part}::text)`
  return sql`select distinct r.id as record, e.id as option ${rows}
      cross join lateral ${optionsIn(value)} as e(id)
    where p.field = ${field} and p.deleted_at is null
      and ${standing(asked)} and e.id = any(${asked.options}::text[])`
}

/** Option -> how many records of the type name it; one that no record names is not there. */
async function countsOf(
  tx: ScopedDb,
  asked: Asked,
  fields: readonly OptionField[],
): Promise<ReadonlyMap<string, number>> {
  const isBeside = ({ in: where }: OptionField): boolean => where === 'link' || where === 'table'
  const [within, beside] = [fields.filter((one) => !isBeside(one)), fields.filter(isBeside)]
  // a record that has the option in itself and beside it is one: they are told apart by their ids then
  const found = [
    ...(within.length === 0 ? [] : [inRecords(asked, within)]),
    ...beside.map((one) => besideRecords(asked, one)),
  ]
  const counted =
    beside.length === 0
      ? countedTogether(asked, within)
      : sql`select f.option, count(*)::int as records
          from (${sql.join(found, sql.raw(' union '))}) f group by f.option`
  const { rows } = await sql<{ option: string; records: number }>`${counted}`.execute(tx)
  return new Map(rows.map(({ option, records }) => [option, records]))
}

const byType = (fields: readonly OptionField[]): ReadonlyMap<string, readonly OptionField[]> =>
  Map.groupBy(fields, ({ type }) => type)

/**
 * How many records that are not in the bin have each of these options in one of the fields (optionFields), in the order of
 * the options. A record that has it in two of them is one. The records of a type are read once for all of it.
 */
export async function optionCounts(
  tx: ScopedDb,
  projectId: string,
  fields: readonly OptionField[],
  options: readonly string[],
): Promise<readonly number[]> {
  const counts: ReadonlyMap<string, number>[] = []
  if (options.length > 0)
    for (const [type, of] of byType(fields))
      counts.push(await countsOf(tx, { projectId, type, options }, of))
  return options.map((option) =>
    counts.reduce((sum, records) => sum + (records.get(option) ?? 0), 0),
  )
}

export interface RuleRows {
  readonly option: string
  /** The record type of the rule table. */
  readonly type: string
  readonly rows: number
}

/**
 * Of these options those that stand in a row of a rule table where a rule looks (`fields`: lookedUpFields): none of them
 * can be closed. Asked again under the lock, as a row is no part of the definition and may have been written meanwhile.
 */
export async function ruleRows(
  tx: ScopedDb,
  projectId: string,
  fields: readonly OptionField[],
  options: readonly string[],
): Promise<readonly RuleRows[]> {
  const found: RuleRows[] = []
  if (options.length === 0) return found
  for (const [type, of] of byType(fields)) {
    const counts = await countsOf(tx, { projectId, type, options }, of)
    found.push(...[...counts].map(([option, rows]) => ({ option, type, rows })))
  }
  return found.toSorted((a, b) => options.indexOf(a.option) - options.indexOf(b.option))
}
