/** What a condition or a filter compares the value of a field as (decision 0019 §1). */
import { GROUP_ITEM } from '@qualitek/definition'
import type { AccessField, AccessModel, JsonObject, JsonValue } from '@qualitek/definition'
import { get, has, obj } from '@qualitek/definition/json'
import { compileCondition } from './condition.ts'
import type { Condition } from './condition.ts'
import type { ReadAs } from './types.ts'

/** By the type of the value (AccessField.type); anything else is compared as it comes. */
const READ_AS: Readonly<Record<string, ReadAs>> = {
  _state: 'choice',
  boolean: 'boolean',
  choice: 'choice',
  date: 'date',
  datetime: 'datetime',
  drawing: null,
  file: null,
  link: null,
  location: null,
  long_text: 'text',
  number: 'number',
  party: 'party',
  photo: null,
  range: null,
  sequence: 'text',
  table: null,
  text: 'text',
  user: 'user',
}
const NUMERIC = ['count', 'sum', 'avg', 'percent', 'count_distinct']

/** `def`: the field as the definition writes it. */
export function readAsOf({ type }: AccessField, def: JsonValue): ReadAs {
  if (type !== undefined && Object.hasOwn(READ_AS, type)) return READ_AS[type] ?? null
  if (type === 'computed' && has(def, 'options')) return 'choice'
  return NUMERIC.some((aggregate) => aggregate === get(def, 'aggregate')) ? 'number' : 'any'
}

/** Of the paths a record type may write in its conditions, those of linked records too; null: no such field is known. */
export function pathTypes(
  definition: JsonObject,
  model: AccessModel,
): (type: string, group: string | null) => (path: string) => ReadAs {
  const fieldAs = (type: string, group: string | null, name: string): ReadAs => {
    const def = get(get(definition, 'record_types'), type)
    const fields = model.recordTypes.get(type)?.fields
    const own = group === null ? fields?.get(name) : fields?.get(group)?.inner.get(name)
    const defs =
      group === null ? get(def, 'fields') : get(get(get(def, 'field_groups'), group), 'fields')
    if (own === undefined) return 'any'
    // worked out from links it is a list of records, which nothing keeps yet
    if (own.kind === 'link') return own.engineWritten ? null : 'link'
    return readAsOf(own, get(defs, name) ?? {})
  }
  return (type, group) => (path) => {
    const item = `${GROUP_ITEM}.`
    if (path.startsWith(item)) return fieldAs(type, group, path.slice(item.length))
    const last = model.steps(type, path)?.at(-1)
    if (last === undefined) return 'any'
    const [head = '', part] = last.path.split('.')
    // the label of an option is a text
    if (path.endsWith('.label') && !last.path.endsWith('label')) return 'text'
    return part === undefined ? fieldAs(last.type, null, head) : fieldAs(last.type, head, part)
  }
}

/** Reads the conditions a view asks of the records of a type: its own filter and the ready ones (decision 0021 §3). */
export function conditionReader(
  definition: JsonObject,
  model: AccessModel,
): (type: string, where: JsonValue) => Condition {
  const asOf = pathTypes(definition, model)
  const settings = obj(get(get(definition, 'project'), 'settings'))
  return (type, where) =>
    compileCondition(where, { settings, siblings: new Set(), asOf: asOf(type, null) })
}
