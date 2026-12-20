/**
 * Immutable updates along a patch path: each container on the way is copied with one child changed; everything
 * else is shared with the input, which is never changed. Integral-float marks (json/float-marks.ts) are kept for the
 * untouched slots.
 */
import { isIntegralFloat, markFloats } from '../json/float-marks.ts'
import { sortedStrings } from '../json/py.ts'
import { has, isArray, isObject } from '../json/value.ts'
import type { JsonArray, JsonObject, JsonValue } from '../json/value.ts'
import { findElement, listText, rebuild, slotsOf } from './arrays.ts'
import { pathText } from './pointer.ts'
import { done, problem } from './types.ts'
import type { Step } from './types.ts'

/** A value to put in place; `asFloat` when it was written as an integral float (`1.0`). */
export interface Insert {
  readonly value: JsonValue
  readonly asFloat: boolean
}

/** Changes the container at the end of the path: (container, last segment, container's path text). */
export type Leaf = (node: JsonValue, seg: string, where: string) => Step<JsonValue>

/** `base` with `key` set to `ins` (or removed when `ins` is undefined), key order kept, a new key last. */
export function objectWith(base: JsonObject, key: string, ins: Insert | undefined): JsonObject {
  const own = Object.entries(base)
  const added: [string, JsonValue][] = ins === undefined || has(base, key) ? [] : [[key, ins.value]]
  const pairs = [
    ...own.flatMap(([k, v]): [string, JsonValue][] => {
      if (k !== key) return [[k, v]]
      return ins === undefined ? [] : [[k, ins.value]]
    }),
    ...added,
  ]
  const out: JsonObject = Object.fromEntries(pairs)
  const floats = pairs
    .map(([k]) => k)
    .filter((k) => (k === key ? ins?.asFloat === true : isIntegralFloat(base, k)))
  markFloats(out, new Set(floats))
  return out
}

/** `base` with element `index` replaced by `ins`. */
export function arrayWith(base: JsonArray, index: number, ins: Insert): JsonArray {
  return rebuild(
    base,
    slotsOf(base).map((x) => (x.src === index ? { value: ins.value, asFloat: ins.asFloat } : x)),
  )
}

export function typeName(v: JsonValue): string {
  if (v === null) return 'null'
  if (isArray(v)) return 'array'
  return typeof v
}

export function missingKey(node: JsonObject, seg: string, where: string): Step<never> {
  const known = listText(sortedStrings(Object.keys(node)))
  return problem('patch.not_found', `no key '${seg}' in ${where}; existing keys: ${known}`)
}

interface Child {
  readonly slot: string | number
  readonly value: JsonValue
}

function childOf(node: JsonValue, seg: string, where: string): Step<Child> {
  if (isObject(node)) {
    return has(node, seg)
      ? done({ slot: seg, value: node[seg] as JsonValue })
      : missingKey(node, seg, where)
  }
  if (isArray(node)) {
    const found = findElement(node, seg, where)
    return found.ok ? done({ slot: found.value, value: node[found.value] as JsonValue }) : found
  }
  return problem(
    'patch.not_container',
    `${where} is a ${typeName(node)}, not an object or array; cannot address '${seg}'`,
  )
}

function setChild(node: JsonValue, slot: string | number, value: JsonValue): JsonValue {
  const ins = { value, asFloat: false }
  if (typeof slot === 'number') return arrayWith(node as JsonArray, slot, ins)
  return objectWith(node as JsonObject, slot, ins)
}

/** Apply `leaf` at the end of `segments`, copying the containers on the way. */
export function updateAt(
  node: JsonValue,
  segments: readonly string[],
  i: number,
  leaf: Leaf,
): Step<JsonValue> {
  const where = pathText(segments, i)
  const seg = segments[i] as string
  if (i === segments.length - 1) return leaf(node, seg, where)
  const child = childOf(node, seg, where)
  if (!child.ok) return child
  const changed = updateAt(child.value.value, segments, i + 1, leaf)
  return changed.ok ? done(setChild(node, child.value.slot, changed.value)) : changed
}
