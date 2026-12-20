/** Copies that keep the float marks (see float-marks.ts); inputs are never changed. */
import { copyFloatMarks } from './float-marks.ts'
import { isArray, isObject } from './value.ts'
import type { JsonArray, JsonObject, JsonValue } from './value.ts'

/** Python copy.deepcopy of a JSON value. */
export function deepCopy<T extends JsonValue>(v: T): T {
  if (isArray(v)) {
    const out: JsonValue[] = v.map((x) => deepCopy(x))
    copyFloatMarks(v, out)
    return out as unknown as T
  }
  if (isObject(v)) {
    const out: JsonObject = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deepCopy(x)]))
    copyFloatMarks(v, out)
    return out as T
  }
  return v
}

/** `{**base, **changes}` keeping the marks of base (changed keys must not be integral floats). */
export function withKeys(base: JsonObject, changes: JsonObject): JsonObject {
  const out: JsonObject = { ...base, ...changes }
  copyFloatMarks(base, out)
  return out
}

/** `{k: v for k, v in base.items() if keep(k)}` keeping the marks. */
export function pick(base: JsonObject, keep: (key: string) => boolean): JsonObject {
  const out: JsonObject = Object.fromEntries(Object.entries(base).filter(([k]) => keep(k)))
  copyFloatMarks(base, out)
  return out
}

export function concat(a: JsonArray, b: JsonArray): JsonArray {
  return [...a, ...b]
}
