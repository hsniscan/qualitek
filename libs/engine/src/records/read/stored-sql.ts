/**
 * A stored value as its field reads it today, in SQL: the twin of storedValue (model/stored.ts). What the cell shows as
 * empty is empty here too, also a value left from another definition, and no such value stops a list.
 */
import { sql } from '@qualitek/db/query'
import type { RawBuilder } from '@qualitek/db/query'
import type { FieldStep, RecordStore } from '../../access/linked-values.ts'
import type { PeopleInSql } from '../../access/people-in-sql.ts'
import { column } from '../../access/sql-parts.ts'
import type { Fragment } from '../../access/sql-parts.ts'
import { LIMITS } from '../model/limits.ts'
import type { RecordField } from '../model/types.ts'

type Value = RawBuilder<unknown>
/** The values of a field, one of a record: an array of the database where the field takes several options. */
export type ValueStore = RecordStore<unknown>
type Of = ValueStore['value']

const ID = '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
const MOMENT = '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9][.][0-9]{3}Z$'

const linkField = ({ path }: FieldStep): string => path
export const targetId = (alias: string): Value => sql`${column(alias, 'id')}`
const store = (type: string, value: Of): ValueStore => ({
  ...{ type: sql.raw(type), value, linked: targetId, linkField },
})

/** Where the value stands in `data`; a field of a group under its item. */
function jsonAt(alias: string, { path, item }: FieldStep): Fragment {
  const data = column(alias, 'data')
  const [head = '', part] = path.split('.')
  return item === null || part === undefined
    ? sql`(${data} -> ${head}::text)`
    : sql`(${data} #> array[${head}, ${item}, ${part}]::text[])`
}

const isKind = (json: Fragment, kind: string): RawBuilder<boolean> =>
  sql<boolean>`jsonb_typeof(${json}) = ${sql.lit(kind)}`
const textIn = (json: Fragment): RawBuilder<string> => sql<string>`(${json} #>> '{}')`

/**
 * The value as a text when it is of the kind, with `data` read a single time: that unpacks the whole of it. Strict, so
 * that a list is not taken for what stands in it; without a word about what is not there.
 */
const ofKind =
  (kind: 'string' | 'number' | 'boolean') =>
  (alias: string, { path, item }: FieldStep): RawBuilder<string | null> => {
    const [head = '', part] = path.split('.')
    const names = item === null || part === undefined ? [head] : [head, item, part]
    const place = names.map((name) => `.${JSON.stringify(name)}`).join('')
    const asked = `strict $${place} ? (@.type() == "${kind}")`
    return sql<
      string | null
    >`(jsonb_path_query_first(${column(alias, 'data')}, ${asked}::jsonpath, '{}', true) #>> '{}')`
  }

/** As `textIn` of `jsonAt`, in one step: of what is no text it is the JSON of it, and of null or nothing it is null. */
function writtenAt(alias: string, { path, item }: FieldStep): Fragment {
  const data = column(alias, 'data')
  const [head = '', part] = path.split('.')
  return item === null || part === undefined
    ? sql`(${data} ->> ${head}::text)`
    : sql`(${data} #>> array[${head}, ${item}, ${part}]::text[])`
}

/**
 * A day as it is written. Asked of every record by a filter or a mark, so each step costs the next one: without a regular
 * expression, and without asking for the kind, since no JSON of anything but a text has ten characters that are digits
 * and two dashes in these places. One `case` in the other: where nothing is written `and` would go on to ask the rest.
 */
const dayAt: Of = (alias, step) => {
  const text = writtenAt(alias, step)
  const { first, last } = LIMITS.years
  return sql`case when ${text} like '____-__-__' then
    case when translate(${text}, '0123456789', '') = '--'
      and ${text} collate "C" >= ${sql.lit(String(first))} and ${text} collate "C" < ${sql.lit(String(last + 1))}
      and pg_input_is_valid(${text}, 'date') then ${text} end end`
}

/** Null where it is not written so, is no time or is in no year we keep. */
function momentIn(json: Fragment): Value {
  const text = textIn(json)
  const { first, last } = LIMITS.years
  return sql`case when ${isKind(json, 'string')} and ${text} ~ ${sql.lit(MOMENT)}
    and left(${text}, 4) collate "C" between ${sql.lit(String(first))} and ${sql.lit(String(last))}
    and pg_input_is_valid(${text}, 'timestamptz') then ${text}::timestamptz end`
}

const idIn = (json: Fragment): RawBuilder<string | null> =>
  sql<
    string | null
  >`case when ${isKind(json, 'string')} and ${textIn(json)} ~ ${sql.lit(ID)} then ${textIn(json)} end`

function optionsIn(json: Fragment, many: boolean): Value {
  const several = sql`when ${isKind(json, 'array')} then (
    select array_agg(${textIn(sql`e`)}) from jsonb_array_elements(${json}) e where ${isKind(sql`e`, 'string')})`
  return sql`case when ${isKind(json, 'string')} then array[${textIn(json)}] ${many ? several : sql``} end`
}

/** The fields every record has beside its own; their values are columns, a moment to the thousandth as it is shown. */
const COLUMNS: Readonly<Record<string, (people: PeopleInSql) => ValueStore | null>> = {
  ...Object.fromEntries(
    ['created_at', 'updated_at'].map((name) => [
      name,
      () =>
        store('timestamptz', (alias) => sql`date_trunc('milliseconds', ${column(alias, name)})`),
    ]),
  ),
  created_by: ({ opened }) => store('text', opened),
  updated_by: ({ changed }) => changed && store('text', changed),
}

const READ_ONCE: readonly RecordField['type'][] = [
  ...(['text', 'long_text', 'number', 'boolean', 'closed'] as const),
]

/** How often working the value out reads `data`: not at all for a column of the record, once, or more often (2). */
export function readsOfData(field: RecordField): 0 | 1 | 2 {
  if (field.type === 'closed' && field.loaded !== null) return readsOfData(field.loaded)
  if (field.type === 'closed' && field.numbered === null) return 0
  return READ_ONCE.includes(field.type) ? 1 : 2
}

const inData =
  (read: (json: Fragment) => Value): Of =>
  (alias, step) =>
    read(jsonAt(alias, step))

/** The value as a text, whatever text it is. */
export const textAt: Of = ofKind('string')

/**
 * Null: no record has a value there that is shown. So it is with what is worked out or comes with a step until those
 * parts of the program are there (Faz 2): they then read `derived` and `state` here.
 */
export function storedIn(field: RecordField, people: PeopleInSql): ValueStore | null {
  switch (field.type) {
    case 'closed': {
      if (field.loaded !== null) return storedIn(field.loaded, people)
      if (Object.hasOwn(COLUMNS, field.path)) return COLUMNS[field.path]?.(people) ?? null
      return field.numbered === null ? null : store('text', textAt)
    }
    case 'text':
    case 'long_text':
      return store('text', textAt)
    case 'number':
      return store('numeric', (alias, step) => sql`${ofKind('number')(alias, step)}::numeric`)
    case 'boolean':
      return store('boolean', (alias, step) => sql`${ofKind('boolean')(alias, step)}::boolean`)
    case 'date':
      // as it is written: its order is that of the days
      return store('text', dayAt)
    case 'datetime':
      return store('timestamptz', inData(momentIn))
    case 'choice':
      return store(
        'text[]',
        inData((json) => optionsIn(json, field.many)),
      )
    case 'party':
      return store('text', inData(idIn))
    case 'user':
      return store(
        'text',
        inData((json) => people.named(idIn(json))),
      )
    case 'range':
      // only asked whether there is one
      return store(
        'boolean',
        inData(
          (json) => sql`case when ${isKind(sql`(${json} -> 'from')`, 'number')}
        and ${isKind(sql`(${json} -> 'to')`, 'number')} then true end`,
        ),
      )
    case 'link':
      return store('uuid', targetId)
    case 'file':
      // shown when files come (5-7)
      return null
    case 'group':
    case 'table':
      return null
  }
}
