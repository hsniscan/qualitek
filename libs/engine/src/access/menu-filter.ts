/** What the filter of a view (`where`) reads: the fields of its records, or the workflows its step events are of. */
import { arr, entries, get, has, isArray, isString, str } from '@qualitek/definition/json'
import type { JsonValue } from '@qualitek/definition'

type Maybe = JsonValue | undefined

/** Values that begin like this read a record that only a rule or an import has (`value` in the schema). */
const NOT_IN_A_VIEW = ['source.', 'lookup.', 'link.']

/** The paths of all parts, or null when one of them cannot be read. */
function together(parts: readonly (readonly string[] | null)[]): readonly string[] | null {
  return parts.includes(null) ? null : parts.flatMap((paths) => paths ?? [])
}

/** The field a value stands for: 'this.x' of the record of the row, 'item.x' of the linked one. */
function valuePaths(value: Maybe, each: string | undefined): readonly string[] | null {
  if (isArray(value)) return together(value.map((item) => valuePaths(item, each)))
  if (!isString(value)) return []
  if (value.startsWith('this.')) return [value.slice(5)]
  if (value.startsWith('item.')) return each === undefined ? null : [`${each}.${value.slice(5)}`]
  return NOT_IN_A_VIEW.some((root) => value.startsWith(root)) ? null : []
}

/**
 * Every path a condition reads, from the record of the row. Null when one cannot be said as a path: a condition over
 * other records (`related`), a value of a record that is not there, or no condition at all.
 */
export function conditionPaths(condition: JsonValue): readonly string[] | null {
  for (const joined of ['all', 'any'])
    if (has(condition, joined)) return together(arr(get(condition, joined)).map(conditionPaths))
  const negated = get(condition, 'not')
  if (negated !== undefined) return conditionPaths(negated)
  const field = str(get(condition, 'field'))
  if (field === undefined || has(condition, 'related')) return null
  const each = str(get(condition, 'each'))
  const compared = entries(condition).filter(([key]) => key !== 'field' && key !== 'each')
  const values = compared.map(([, value]) => valuePaths(value, each))
  return together([[each === undefined ? field : `${each}.${field}`], ...values])
}

/**
 * The workflows step events must be of, from the conditions that always hold: the filter itself or the parts of an
 * `all`. Empty when none says so; an item that is not the id of a workflow is found out by the caller.
 */
export function filteredWorkflows(where: Maybe): readonly JsonValue[] {
  if (has(where, 'all')) return arr(get(where, 'all')).flatMap(filteredWorkflows)
  if (get(where, 'field') !== 'workflow') return []
  const one = get(where, 'is')
  return [...(one === undefined ? [] : [one]), ...arr(get(where, 'in'))]
}
