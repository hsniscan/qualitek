/**
 * The fields of the records an option of a list can be written in (decision 0031, "6b-4'ün tarifi"): what the records are
 * counted by, and what the rows of a rule table are asked by before an option is closed.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { accessModel } from '@qualitek/definition'
import { arr, entries, get, isString, str } from '@qualitek/definition/json'

export interface OptionField {
  readonly type: string
  /**
   * Where the value stands: in the record itself, in each item of a group, beside each link, or in each row of a table.
   * But for the first, `field` is that of the group, the link or the table and `part` the one in it.
   */
  readonly in: 'record' | 'group' | 'link' | 'table'
  readonly field: string
  readonly part: string | null
}

const INNER = [
  ['link', 'through'],
  ['table', 'columns'],
] as const

/**
 * Not those that are worked out, whose value nobody wrote, unless a file may have written it (`importable`, decision 0034
 * §5); nor those in the archive: nobody sees them. Nor the holder of a
 * workflow, which is written with the steps (Faz 2).
 */
export function optionFields(definition: JsonObject, list: string): readonly OptionField[] {
  const takes = (field: JsonValue): boolean =>
    get(field, 'type') === 'choice' && get(field, 'options') === list
  const partsOf = (fields: JsonValue | undefined): readonly string[] =>
    entries(fields).flatMap(([part, field]) => (takes(field) ? [part] : []))
  // the list stands where the value is gathered from
  const { recordTypes } = accessModel(definition)
  const isLoaded = (type: string, name: string, part: string | null): boolean => {
    const own = recordTypes.get(type)?.fields.get(name)
    const field = part === null ? own : own?.inner.get(part)
    return field?.loaded !== undefined && field.type === 'choice' && field.options === list
  }
  return entries(get(definition, 'record_types')).flatMap(([type, def]): OptionField[] => [
    ...entries(get(def, 'fields')).flatMap(([field, one]): OptionField[] => [
      ...(takes(one) || isLoaded(type, field, null)
        ? [{ type, in: 'record' as const, field, part: null }]
        : []),
      ...INNER.flatMap(([kind, key]) =>
        get(one, 'type') === kind
          ? partsOf(get(one, key)).map((part) => ({ type, in: kind, field, part }))
          : [],
      ),
    ]),
    ...entries(get(def, 'field_groups')).flatMap(([field, group]) =>
      entries(get(group, 'fields'))
        .filter(([part, one]) => takes(one) || isLoaded(type, field, part))
        .map(([part]) => ({ type, in: 'group' as const, field, part })),
    ),
  ])
}

/** The fields of a row an entry of `match` reads. */
const rowFields = (entry: JsonValue): readonly string[] =>
  isString(entry) ? [entry] : ['in', 'from', 'to'].map((key) => get(entry, key)).filter(isString)

/**
 * Of the fields of the list those a rule looks its rows up by: an option that stands in one cannot be closed (decision
 * 180). What a rule only gives is none of them.
 */
export function lookedUpFields(definition: JsonObject, list: string): readonly OptionField[] {
  const lookups = arr(get(definition, 'rules')).map((rule) => get(rule, 'lookup'))
  return optionFields(definition, list).filter(
    (one) =>
      one.in === 'record' &&
      lookups.some(
        (lookup) =>
          str(get(lookup, 'table')) === one.type &&
          arr(get(lookup, 'match')).flatMap(rowFields).includes(one.field),
      ),
  )
}
