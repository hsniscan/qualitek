/**
 * The values of a record that was read, for the projection (access/project.ts): every wanted field in the form the
 * answer has, null when it has no value. Of a person and a party only what `tell` makes of them.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import type { SeeAction } from '../../access/grant.ts'
import type { PersonAsked } from '../../access/people-of-records.ts'
import type { LinkedRow, RowValues, TableRow } from '../../access/project.ts'
import type { Told } from '../../access/told.ts'
import { storedValue } from '../model/stored.ts'
import type { CompiledRecords, PartField, PartFields, RecordField } from '../model/types.ts'
import type { LoadedRecord, StoredRecord } from './load.ts'
import type { WantedField } from './wanted.ts'

/** Asked for every person and party the values name; the answer stands in the place of the id. */
export interface Tell {
  readonly person: (userId: string, did: PersonAsked['did'], record: StoredRecord) => Told | null
  readonly party: (partyId: string) => Told | null
}

/** Beside the record: how its type is written down, and what is told of the people in it. */
export interface ValueContext {
  readonly models: CompiledRecords
  readonly tell: Tell
}

type Of<K extends RecordField['type']> = Extract<RecordField, { type: K }>

/** The fields every record has beside its own; their values are columns. */
const OF_EVERY_RECORD: Readonly<
  Record<string, (r: StoredRecord, { person }: Tell) => string | Told | null>
> = {
  created_at: (r) => r.created_at.toISOString(),
  updated_at: (r) => r.updated_at.toISOString(),
  created_by: (r, { person }) => person(r.created_by, 'opened', r),
  updated_by: (r, { person }) => person(r.updated_by, 'changed', r),
}

/** Makes the values of one record out of what is stored of them, wherever in it a field stands. */
function valueMaker(
  { tell }: ValueContext,
  r: StoredRecord,
): {
  readonly one: (field: PartField, raw: JsonValue | undefined) => JsonValue | Told | null
  readonly parts: (fields: PartFields, data: JsonValue | undefined) => RowValues
} {
  const one = (field: PartField, raw: JsonValue | undefined): JsonValue | Told | null => {
    const value = storedValue(field, raw)
    if (field.type !== 'user' && field.type !== 'party') return value
    if (typeof value !== 'string') return null
    return field.type === 'user' ? tell.person(value, 'is named', r) : tell.party(value)
  }
  const parts = (fields: PartFields, data: JsonValue | undefined): RowValues =>
    Object.fromEntries([...fields].map(([name, field]) => [name, one(field, get(data, name))]))
  return { one, parts }
}

type Maker = ReturnType<typeof valueMaker>

/** An item that is out of use stays where the record has something in it, or where it was asked for. */
function groupValue(
  field: Of<'group'>,
  { items: wanted }: WantedField,
  data: JsonValue | undefined,
  { parts }: Maker,
): RowValues {
  const items = [...field.items].filter(([item, { active }]) =>
    wanted === null ? active || get(data, item) !== undefined : wanted.has(item),
  )
  return Object.fromEntries(
    items.map(([item, { fields }]) => {
      const names = wanted?.get(item)
      const own = [...fields].filter(([name]) => names === undefined || names.has(name))
      return [item, parts(new Map(own), get(data, item))]
    }),
  )
}

const linkValue = <A extends SeeAction>(
  field: Of<'link'>,
  links: LoadedRecord<A>['links'],
  ctx: ValueContext,
  { parts }: Maker,
): readonly LinkedRow<A>[] =>
  (links.get(field.path) ?? []).map(({ link, position, through, target, marks, record }) => ({
    ...{ ...target, marks, link },
    ...(field.slots ? { slot: position } : {}),
    ...(field.through.size === 0 ? {} : { through: parts(field.through, through) }),
    ...(record === null ? {} : { values: recordValues(record, ctx) }),
  }))

const tableValue = (
  field: Of<'table'>,
  rows: LoadedRecord<SeeAction>['rows'],
  { parts }: Maker,
): readonly TableRow[] =>
  (rows.get(field.path) ?? []).map(({ row_key, data }) => ({
    row: row_key,
    values: parts(field.columns, data),
  }))

export function recordValues<A extends SeeAction>(
  record: LoadedRecord<A>,
  ctx: ValueContext,
): RowValues {
  const { stored, wanted, links, rows } = record
  const fields = ctx.models.types.get(stored.type)?.fields
  const maker = valueMaker(ctx, stored)
  const data: JsonObject = stored.data
  const valueOf = (name: string, own: WantedField): unknown => {
    if (Object.hasOwn(OF_EVERY_RECORD, name)) return OF_EVERY_RECORD[name]?.(stored, ctx.tell)
    const field = fields?.get(name)
    if (field === undefined) return null
    switch (field.type) {
      case 'group':
        return groupValue(field, own, get(data, name), maker)
      case 'link':
        return linkValue(field, links, ctx, maker)
      case 'table':
        return tableValue(field, rows, maker)
      default:
        return maker.one(field, get(data, name))
    }
  }
  return Object.fromEntries([...wanted].map(([name, own]) => [name, valueOf(name, own)]))
}
