/**
 * Where a definition names an option of a list (decision 0031, "6b-4'ün tarifi"): noted while the cross-references are
 * checked, because only there is it known which field a value is compared with or written into. It never adds an error:
 * a definition that was valid stays so. The Python validator collects nothing of it.
 */
import { arr, entries, get, has, isArray, isString } from '../json/value.ts'
import type { JsonValue, Maybe } from '../json/value.ts'
import type { FieldDef, State } from './state.ts'

const SETTING = 'settings.'

/** The texts of a value; a setting stands for what it is set to. */
function textsOf(v: State, value: Maybe): readonly string[] {
  if (isArray(value)) return value.flatMap((one) => textsOf(v, one))
  if (!isString(value)) return []
  if (!value.startsWith(SETTING)) return [value]
  const set = get(get(v.settings, value.slice(SETTING.length)), 'value')
  return (isArray(set) ? set : [set]).filter((one) => isString(one))
}

/** `value` stands where an option of the list is meant; whatever is no option of it is nothing here. */
export function noteOptions(v: State, where: string, value: Maybe, list: Maybe): void {
  if (!isString(list) || !has(v.options, list)) return
  for (const option of textsOf(v, value)) v.optionUses.push({ where, list, option })
}

/** `value` is compared with the field, whatever the operator, or written into it. */
export function noteFieldOptions(
  v: State,
  where: string,
  value: Maybe,
  field: FieldDef | null | undefined,
): void {
  const type = get(field ?? undefined, 'type')
  if (type === 'choice' || type === 'computed')
    noteOptions(v, where, value, get(field ?? undefined, 'options'))
}

/** A text by itself as the value of a case is an option of the field that is worked out, however deep the case is. */
export function caseValues(expression: Maybe): readonly JsonValue[] {
  const values = arr(get(expression, 'cases')).flatMap((one) => get(one, 'value') ?? [])
  return [
    ...values.filter(isString),
    ...[...arr(get(expression, 'args')), ...values].flatMap(caseValues),
  ]
}

/** The ids of the items of every list. */
export const knownOptions = (v: State): ReadonlyMap<string, ReadonlySet<Maybe>> =>
  new Map(
    entries(v.options).map(([id, list]) => [
      id,
      new Set(arr(get(list, 'items')).map((item) => get(item, 'id'))),
    ]),
  )
