/**
 * Arrays in a patch path (decision 0006). An array whose elements are all objects with a string `id` is addressed
 * by id; an array of plain values by value; any other array (objects without `id`, nested arrays, or a mix) has no
 * element addressing: only '-' append and replacing or removing the whole array.
 */
import { isIntegralFloat, markFloats } from '../json/float-marks.ts'
import { get, isArray, isObject, isString } from '../json/value.ts'
import type { JsonArray, JsonValue } from '../json/value.ts'
import { done, problem } from './types.ts'
import type { Step } from './types.ts'

export type ArrayKind = 'empty' | 'ids' | 'values' | 'other'

const DIGITS = /^\d+$/
const LIST_LIMIT = 20

export function idOf(v: JsonValue | undefined): string | undefined {
  const id = get(v, 'id')
  return isString(id) ? id : undefined
}

export function arrayKind(a: JsonArray): ArrayKind {
  if (a.length === 0) return 'empty'
  if (a.every((x) => idOf(x) !== undefined)) return 'ids'
  if (a.every((x) => !isObject(x) && !isArray(x))) return 'values'
  return 'other'
}

/** The text of a plain value as it appears in a path segment. */
export function valueText(v: JsonValue): string {
  return isString(v) ? v : JSON.stringify(v)
}

/** A short comma list, cut after LIST_LIMIT items. */
export function listText(items: readonly string[]): string {
  const shown = items.slice(0, LIST_LIMIT).join(', ')
  return items.length > LIST_LIMIT ? `${shown}, …` : shown
}

export function noAddressingMessage(where: string): string {
  return (
    `elements of ${where} have no 'id' (or the array mixes kinds), so they cannot be addressed; ` +
    "append with '-' or replace or remove the whole array"
  )
}

function notFound(a: JsonArray, kind: 'ids' | 'values', seg: string, where: string): Step<number> {
  const ids = kind === 'ids'
  const known = listText(a.map((x) => (ids ? (idOf(x) ?? '') : valueText(x))))
  const listed = ids ? `ids: ${known}` : `values: ${known}`
  if (DIGITS.test(seg)) {
    const by = ids ? 'by id' : 'by value'
    return problem(
      'patch.numeric_index',
      `numeric indexes are not accepted: address elements of ${where} ${by}; ${listed}`,
    )
  }
  const what = ids ? 'id' : 'value'
  return problem('patch.not_found', `no element with ${what} '${seg}' in ${where}; ${listed}`)
}

/** Index of the element `seg` names in `a` (located at `where`). */
export function findElement(a: JsonArray, seg: string, where: string): Step<number> {
  if (seg === '-') {
    return problem(
      'patch.bad_append',
      `'-' appends to ${where}; it is only allowed as the last segment of add`,
    )
  }
  const kind = arrayKind(a)
  if (kind === 'empty')
    return problem('patch.not_found', `no element '${seg}' in ${where}; the array is empty`)
  if (kind === 'other') return problem('patch.no_element_addressing', noAddressingMessage(where))
  const matches = a.flatMap((x, i) =>
    (kind === 'ids' ? idOf(x) : valueText(x)) === seg ? [i] : [],
  )
  if (matches.length > 1) {
    return problem(
      'patch.ambiguous',
      `${String(matches.length)} elements of ${where} match '${seg}'`,
    )
  }
  const [index] = matches
  return index === undefined ? notFound(a, kind, seg, where) : done(index)
}

/** One element of a rebuilt array: taken from index `src` of the source, or new (`asFloat` as written). */
export interface Slot {
  readonly value: JsonValue
  readonly src?: number
  readonly asFloat?: boolean
}

/** A new array of `items`, keeping the integral-float marks of elements taken from `from`. */
export function rebuild(from: JsonArray, items: readonly Slot[]): JsonArray {
  const out = items.map((x) => x.value)
  const marked = (x: Slot): boolean =>
    x.asFloat === true || (x.src !== undefined && isIntegralFloat(from, x.src))
  markFloats(out, new Set(items.flatMap((x, i) => (marked(x) ? [String(i)] : []))))
  return out
}

/** The elements of `a` as slots taken from their own index. */
export function slotsOf(a: JsonArray): Slot[] {
  return a.map((value, src) => ({ value, src }))
}
