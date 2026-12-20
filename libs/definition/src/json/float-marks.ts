/**
 * Python keeps `0.0` and `0` apart (float vs int); JavaScript numbers do not. A value written with a fraction or
 * an exponent whose value is integral (`0.0`, `1e3`) is remembered per container and key, so that output and
 * messages print it as Python would (`0.0`, `1000.0`). Non-integral numbers print the same either way.
 */
import type { JsonArray, JsonObject } from './value.ts'

type Container = JsonObject | JsonArray

const marks = new WeakMap<object, ReadonlySet<string>>()

export function markFloats(container: Container, slots: ReadonlySet<string>): void {
  if (slots.size > 0) marks.set(container, slots)
}

/** Whether container[key] was written as a float with an integral value. */
export function isIntegralFloat(container: Container, key: string | number): boolean {
  return marks.get(container)?.has(String(key)) === true
}

/** Carry the marks of `from` to `to` for the keys both share with the same value. */
export function copyFloatMarks(from: Container, to: Container): void {
  const slots = marks.get(from)
  if (slots !== undefined) marks.set(to, slots)
}
