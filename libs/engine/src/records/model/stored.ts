/**
 * A stored value as its field reads it today (decision 0019 §2). The definition may have changed since it was written:
 * a value that is not one of its field counts as none, as it does in a condition (evaluate.ts).
 */
import type { JsonValue } from '@qualitek/definition'
import { isArray, isObject } from '@qualitek/definition/json'
import { rowId } from './ids.ts'
import { checkDay, checkMoment } from './times.ts'
import type { PartField } from './types.ts'

const isText = (value: JsonValue): value is string => typeof value === 'string'

function rangeOf(value: JsonValue): JsonValue | null {
  const { from, to } = isObject(value) ? value : {}
  return typeof from === 'number' && typeof to === 'number' ? { from, to } : null
}

/** One option of a field that takes several now is the only one of them; several of one that takes one are none. */
function optionsOf(value: JsonValue, many: boolean): JsonValue | null {
  if (!many) return isText(value) ? value : null
  const chosen = (isArray(value) ? value : [value]).filter(isText)
  return chosen.length === 0 ? null : chosen
}

/**
 * Null: there is none. Of a person or a party the id, which is not to be given as it stands. A field that nobody writes
 * holds none, but for the number the engine has given and for what an upload wrote.
 */
export function storedValue(field: PartField, value: JsonValue | undefined): JsonValue | null {
  if (value === undefined || value === null) return null
  switch (field.type) {
    case 'closed':
      if (field.loaded !== null) return storedValue(field.loaded, value)
      return field.numbered !== null && isText(value) ? value : null
    case 'text':
    case 'long_text':
      return isText(value) ? value : null
    case 'number':
    case 'boolean':
      return typeof value === field.type ? value : null
    case 'date':
      return isText(value) && checkDay(value) === value ? value : null
    case 'datetime':
      return isText(value) && checkMoment(value) === value ? value : null
    case 'choice':
      return optionsOf(value, field.many)
    case 'range':
      return rangeOf(value)
    case 'party':
    case 'user':
      return rowId(value)
    case 'file':
      // the id of a file is no use without its name and its address, which come with 5-7
      return null
  }
}
