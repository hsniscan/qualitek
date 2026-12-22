import { isArray, isObject } from './value.ts'
import type { JsonValue } from './value.ts'

/**
 * One text for each value: the same for two values exactly when jsonEqual says that they are equal, so the order of
 * keys is not in it. For looking a value up in a set and for hashing; it is not read back.
 */
export function canonicalJson(value: JsonValue): string {
  if (isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (isObject(value)) {
    const pairs = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key] as JsonValue)}`)
    return `{${pairs.join(',')}}`
  }
  // JSON.stringify would write a number too large for JSON as null
  return typeof value === 'string' ? JSON.stringify(value) : String(value)
}
