/** The plain fields of a record and those of its groups, read from a request (decision 0019 §2). */
import type { JsonValue } from '@qualitek/definition'
import { get, isObject, obj } from '@qualitek/definition/json'
import type { WriteRequest } from './check.ts'
import type { DataPart } from './data.ts'
import { errorAt, nameTold } from './errors.ts'
import type { FieldError } from './errors.ts'
import { readParts } from './parts.ts'
import type { Parts } from './parts.ts'
import type { GroupField, PartFields, RecordField } from './types.ts'

export type Json = Readonly<Record<string, unknown>>

export interface Section extends DataPart {
  readonly fields: PartFields
  readonly parts: Parts
}

export interface ReadSections {
  readonly errors: readonly FieldError[]
  readonly sections: readonly Section[]
}

type FieldOf<T extends RecordField['type']> = Extract<RecordField, { type: T }>

/** The fields of one type the request names and the person sees. */
export const namedFields = <T extends RecordField['type']>(
  { model, sees }: WriteRequest,
  raw: Json,
  type: T,
): readonly (readonly [string, FieldOf<T>, unknown])[] =>
  [...model.fields].flatMap(([name, field]) =>
    field.type === type && Object.hasOwn(raw, name) && sees(field.path)
      ? [[name, field as FieldOf<T>, raw[name]] as const]
      : [],
  )

/** Names nobody knows are told here too, so that a link that is hidden and no field at all look the same. */
function plainSection({ model, now, sees }: WriteRequest, raw: Json): Section {
  const fields = model.plain
  const own = Object.entries(raw).filter(([name]) => {
    const field = model.fields.get(name)
    return field === undefined || fields.has(name) || !sees(field.path)
  })
  const place = { fields, prefix: '', at: {}, sees }
  const parts = readParts(place, Object.fromEntries(own), now?.data ?? null)
  return { group: null, item: null, fields, parts }
}

function formErrors(field: GroupField, value: unknown): readonly FieldError[] {
  const { path } = field
  // nothing is emptied by leaving it out, and a whole group is not emptied by one word
  if (!isObject(value)) return [errorAt({ path }, 'wrong_type')]
  return Object.entries(value).flatMap(([item, parts]) => {
    if (!field.items.has(item)) return [errorAt({ path, item: nameTold(item) }, 'unknown_field')]
    return isObject(parts) ? [] : [errorAt({ path, item }, 'wrong_type')]
  })
}

/** The items of a group the request names; in a new record all of them, for what a new one needs. */
function groupSections(request: WriteRequest, raw: Json, group: string): readonly Section[] {
  const { model, now, sees } = request
  const field = model.fields.get(group)
  if (field?.type !== 'group') return []
  const written = sees(field.path) ? obj(raw[group] as JsonValue | undefined) : {}
  return [...field.items].flatMap(([item, fields]) => {
    const value = get(written, item)
    if (now !== null && !isObject(value)) return []
    const place = { fields, prefix: `${field.path}.`, at: { item }, sees }
    const before = now === null ? null : obj(get(get(now.data, group), item))
    return [{ group, item, fields, parts: readParts(place, obj(value), before) }]
  })
}

export function readSections(request: WriteRequest, raw: Json): ReadSections {
  const groups = [...request.model.fields.keys()].flatMap((id) => groupSections(request, raw, id))
  const sections = [plainSection(request, raw), ...groups]
  const forms = namedFields(request, raw, 'group').flatMap(([, field, v]) => formErrors(field, v))
  return { sections, errors: [...sections.flatMap(({ parts }) => parts.errors), ...forms] }
}
