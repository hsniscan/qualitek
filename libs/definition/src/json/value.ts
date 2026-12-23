/** JSON values as read from definition and package files. Containers are never mutated after parsing. */
export type JsonPrimitive = null | boolean | number | string
export type JsonValue = JsonPrimitive | JsonArray | JsonObject
export type JsonArray = readonly JsonValue[]
export interface JsonObject {
  readonly [key: string]: JsonValue
}

/** An absent value (missing key) is `undefined`; JSON null is `null`. */
export type Maybe = JsonValue | undefined

export const EMPTY_OBJECT: JsonObject = Object.freeze({})
export const EMPTY_ARRAY: JsonArray = Object.freeze([])

export function isObject(v: unknown): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export function isArray(v: unknown): v is JsonArray {
  return Array.isArray(v)
}

export function isString(v: unknown): v is string {
  return typeof v === 'string'
}

/** Python `isinstance(v, (int, float)) and not isinstance(v, bool)`. */
export function isNumber(v: unknown): v is number {
  return typeof v === 'number'
}

/** `v` when it is an object, else the empty object (Python `x.get(k, {})` on a well-formed part). */
export function obj(v: Maybe): JsonObject {
  return isObject(v) ? v : EMPTY_OBJECT
}

/** `v` when it is an array, else the empty array. */
export function arr(v: Maybe): JsonArray {
  return isArray(v) ? v : EMPTY_ARRAY
}

/** `v` when it is a string, else undefined. */
export function str(v: Maybe): string | undefined {
  return typeof v === 'string' ? v : undefined
}

/** Own key lookup (Python `d.get(k)`); prototype keys are never seen. */
export function get(o: Maybe, key: string): Maybe {
  if (!isObject(o) || !Object.hasOwn(o, key)) return undefined
  return o[key]
}

/** Python `key in d`. */
export function has(o: Maybe, key: string): boolean {
  return isObject(o) && Object.hasOwn(o, key)
}

/** Strings of a list, in order (non-strings skipped). */
export function strings(v: Maybe): string[] {
  return arr(v).filter(isString)
}

export function keys(o: Maybe): string[] {
  return isObject(o) ? Object.keys(o) : []
}

export function entries(o: Maybe): [string, JsonValue][] {
  return isObject(o) ? Object.entries(o) : []
}

/** Whether two values are one: the order of the keys of an object says nothing, true is not 1. */
export function jsonEqual(a: JsonValue, b: JsonValue): boolean {
  if (a === b) return true
  if (isArray(a) && isArray(b)) {
    return a.length === b.length && a.every((x, i) => jsonEqual(x, b[i] as JsonValue))
  }
  if (isObject(a) && isObject(b)) {
    const ka = Object.keys(a)
    return (
      ka.length === Object.keys(b).length &&
      ka.every((k) => Object.hasOwn(b, k) && jsonEqual(a[k] as JsonValue, b[k] as JsonValue))
    )
  }
  return false
}
