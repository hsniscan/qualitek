/** One value put into a definition by its place: keys, and the index of an element of an array. */
import { has, isArray, isObject } from '../json/value.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { arrayWith, objectWith } from './walk.ts'

export type Place = readonly (string | number)[]

function set(node: JsonValue, place: Place, value: JsonValue | undefined): JsonValue {
  const [seg, ...rest] = place
  const missing = (): never => {
    throw new RangeError(`no '${String(seg)}' on the way to the place`)
  }
  if (isArray(node) && typeof seg === 'number') {
    const child = node[seg] ?? missing()
    const next = rest.length > 0 ? set(child, rest, value) : value
    // an element is addressed by its index, so taking one out would move the others
    return next === undefined ? missing() : arrayWith(node, seg, { value: next, asFloat: false })
  }
  if (!isObject(node) || typeof seg !== 'string') return missing()
  if (rest.length > 0) {
    const child = has(node, seg) ? (node[seg] as JsonValue) : missing()
    return objectWith(node, seg, { value: set(child, rest, value), asFloat: false })
  }
  return objectWith(node, seg, value === undefined ? undefined : { value, asFloat: false })
}

/**
 * `root` with `value` at `place`; undefined takes the key out. A new key goes last. Everything beside the way is shared
 * with the input, which is never changed. RangeError when the way there does not exist.
 */
export function setIn(root: JsonObject, place: Place, value: JsonValue | undefined): JsonObject {
  return set(root, place, value) as JsonObject
}
