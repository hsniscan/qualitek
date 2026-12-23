/**
 * Filtering and sorting by a field, also one read through links (decision 0014 §8 rule 6, §9). A linked record the
 * person does not see, or one whose field is not shown, counts as an empty value: otherwise its number could be found
 * letter by letter with a filter. The visible targets are worked out first and the rows looked up in them.
 *
 *   const steps = queryPath(access, grant, 'doc.title')            null: unknown_field
 *   const title = valueQuery(steps, scope, store)
 *   select ... from record r
 *    where ${rows.covers('r')} and ${title.some('r', (v) => sql`${v} = ${asked}`)}
 *    order by ${title.value('r')} nulls last, r.id
 */
import { sql } from '@qualitek/db/query'
import type { RawBuilder } from '@qualitek/db/query'
import { liveLink } from './link-walk.ts'
import type { QueryStep } from './query.ts'
import { rowFilter } from './row-filter.ts'
import { column, inSet } from './sql-parts.ts'
import type { Condition, Fragment, InProject } from './sql-parts.ts'

export type TextValue = RawBuilder<string | null>
type FieldStep = QueryStep & { readonly path: string }

/** How the record functions keep a record (İş 5); the access layer knows only the tables. */
export interface RecordStore {
  /** The value of a field that is no link, as text, of the record `alias`; for a field of a group see `step.item`. */
  readonly value: (alias: string, step: FieldStep) => TextValue
  /** record_link.field of a link. */
  readonly linkField: (step: FieldStep) => string
}

export interface ValueQuery {
  /** Whether a value of the row passes the test. An empty value is not tested. */
  readonly some: (row: string, test: (value: TextValue) => Condition) => Condition
  /** Whether the row has no value that the person sees. */
  readonly empty: (row: string) => Condition
  /**
   * The value to sort by, the lowest one of a row with many; null when it is empty. Worked out once for all rows and
   * looked up, never joined: a join that takes the values for few compares every row with every value.
   */
  readonly value: (row: string) => TextValue
}

const NO_VALUES: Fragment = sql`select null::uuid as id, null::text as value where false`

function fieldValue(alias: string, step: QueryStep, store: RecordStore): TextValue {
  if (step.path === null) return sql<string | null>`${column(alias, 'key')}`
  return store.value(alias, { ...step, path: step.path })
}

/**
 * The links of a field as (from_id, to_id); with `index` only the one in that place of its record, from 0. A link to a
 * record that is not seen keeps its place. Where the places are numbered the link says its own: when the first one is
 * emptied, the second does not become the first. Otherwise the links are counted. The places of all records are then
 * worked out at once and not compared in a condition: how many rows one leaves the database cannot guess, and a wrong
 * guess takes seconds.
 */
function linksOf(field: string, { index, slots }: QueryStep, at: InProject): Fragment {
  const links = sql`from record_link k where ${liveLink('k', field, at)}`
  if (index === null) return sql`select k.from_id, k.to_id ${links}`
  if (slots) return sql`select k.from_id, k.to_id ${links} and k.position = ${index}`
  return sql`
    select k.from_id, (array_agg(k.to_id order by k.position, k.id))[${index + 1}::int] as to_id
      ${links} group by k.from_id`
}

/**
 * (id, value) of the records a step reads, one row for each value that is not empty. `first`: these are the rows of the
 * list, whose own filter is asked beside it.
 */
function valuesOf(
  [step, ...rest]: readonly QueryStep[],
  at: InProject,
  store: RecordStore,
  first: boolean,
): Fragment {
  if (step === undefined || step.grant === null) return NO_VALUES
  const seen = rowFilter(step.grant, at)
  if (rest.length === 0 || step.path === null) {
    const value = fieldValue('t', step, store)
    return sql`select t.id, ${value} as value from record t where ${seen.covers('t')} and ${value} is not null`
  }
  const field = store.linkField({ ...step, path: step.path })
  const from = first
    ? sql``
    : sql`where ${inSet(sql`l.from_id`, sql`select t.id from record t where ${seen.covers('t')}`)}`
  return sql`
    select l.from_id as id, v.value from (${linksOf(field, step, at)}) l
      join (${valuesOf(rest, at, store, false)}) v on v.id = l.to_id ${from}`
}

/** `steps` as queryPath gives them: never empty, the first one read from the row itself. */
export function valueQuery(
  steps: readonly QueryStep[],
  at: InProject,
  store: RecordStore,
): ValueQuery {
  const [first] = steps
  if (first === undefined) throw new Error('value query: no steps')
  if (steps.length === 1) {
    return {
      some: (row, test) => sql<boolean>`(${test(fieldValue(row, first, store))}) is true`,
      empty: (row) => sql<boolean>`${fieldValue(row, first, store)} is null`,
      value: (row) => fieldValue(row, first, store),
    }
  }
  const values = valuesOf(steps, at, store, true)
  const passing = (condition: Condition): Fragment =>
    sql`select v.id from (${values}) v where ${condition}`
  return {
    some: (row, test) =>
      inSet(column(row, 'id'), passing(test(sql<string | null>`${column('v', 'value')}`))),
    empty: (row) => sql<boolean>`not ${inSet(column(row, 'id'), passing(sql<boolean>`true`))}`,
    value: (row) => sql<string | null>`(
      select jsonb_object_agg(v.id, v.value)
        from (select v.id, min(v.value) as value from (${values}) v group by v.id) v)
      ->> ${column(row, 'id')}::text`,
  }
}
