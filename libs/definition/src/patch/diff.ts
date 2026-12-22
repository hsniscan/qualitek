/**
 * From two definitions to the patch (decision 0006) that turns one into the other, and with the two swapped to the
 * patch that takes it back. It knows no package, module or record type. Rules, walking both in key order:
 * - a key only the target has is added whole; a key only the base has is removed;
 * - two objects are descended into, unless adding the new keys at the end would give a different key order than
 *   the target's (then the object is replaced whole, so replaying the patch gives the same bytes);
 * - so are two arrays that hold the same elements by id in the same order;
 * - an empty base array gets the target's elements appended one by one ('/-'), unless the patch format could not
 *   append them in that order (an element without a unique id after elements addressed by id): replaced whole;
 * - any other difference (value, type, float mark, key order) is a replace.
 * The root cannot be replaced: the target's root keys must be in the order the replay gives, the base's keys in
 * base order, then any other keys. Any other order is a RangeError.
 * Op values are the target's own values (shared, not copied); integral floats keep their mark on the op.
 */
import { isIntegralFloat, markFloats } from '../json/float-marks.ts'
import { has, isArray, isObject, keys } from '../json/value.ts'
import type { JsonArray, JsonObject, JsonValue } from '../json/value.ts'
import { idOf } from './arrays.ts'
import { encodeSegment } from './pointer.ts'
import type { DefinitionPatch, PatchOp, PatchOpName } from './types.ts'

/** A value in its container, with whether it was written as an integral float (`1.0`). */
interface Slot {
  readonly value: JsonValue
  readonly asFloat: boolean
}

function slotOf(container: JsonObject | JsonArray, key: string | number): Slot {
  const value = (container as Record<string | number, JsonValue>)[key] as JsonValue
  return { value, asFloat: isIntegralFloat(container, key) }
}

function pointer(segments: readonly string[]): string {
  return `/${segments.map(encodeSegment).join('/')}`
}

function op(name: PatchOpName, segments: readonly string[], slot?: Slot): PatchOp {
  const path = pointer(segments)
  if (slot === undefined) return { op: name, path }
  const out: PatchOp = { op: name, path, value: slot.value }
  if (slot.asFloat) markFloats(out as unknown as JsonObject, new Set(['value']))
  return out
}

/** Whether the order of keys counts; a definition that comes from a jsonb column has lost its own. */
type Order = 'exact' | 'any'

/** Same value and same float marks; with 'exact' what writeJson would print the same. */
function identical(a: Slot, b: Slot, order: Order): boolean {
  const x = a.value
  const y = b.value
  if (isArray(x)) {
    return (
      isArray(y) &&
      x.length === y.length &&
      x.every((_, i) => identical(slotOf(x, i), slotOf(y, i), order))
    )
  }
  if (isObject(x)) {
    const kx = keys(x)
    const ky = keys(y)
    return (
      isObject(y) &&
      kx.length === ky.length &&
      kx.every((k, i) => (order === 'any' ? has(y, k) : k === ky[i])) &&
      kx.every((k) => identical(slotOf(x, k), slotOf(y, k), order))
    )
  }
  return Object.is(x, y) && a.asFloat === b.asFloat
}

/** Whether descending (keys kept in base order, new keys appended) ends in the target's key order. */
function keepsOrder(base: JsonObject, target: JsonObject): boolean {
  const kept = keys(base).filter((k) => has(target, k))
  const added = keys(target).filter((k) => !has(base, k))
  const order = keys(target)
  return [...kept, ...added].every((k, i) => k === order[i])
}

/** Whether applyOps can append the items one by one: id-addressed arrays need a new, unique id each time. */
function appendable(items: JsonArray): boolean {
  const seen = new Set<string>()
  let allIds = true
  for (const item of items) {
    const id = idOf(item)
    if (seen.size > 0 && allIds && (id === undefined || seen.has(id))) return false
    if (id === undefined) allIds = false
    else seen.add(id)
  }
  return true
}

/** Whether both arrays hold the same elements by id, in the same order: then only what changed in them is written. */
function sameElements(a: JsonArray, b: JsonArray): boolean {
  const ids = a.map(idOf)
  // '-' in a path appends
  if (ids.includes(undefined) || ids.includes('-') || new Set(ids).size < ids.length) return false
  return a.length === b.length && b.every((x, i) => idOf(x) === ids[i])
}

function diffObject(
  base: JsonObject,
  target: JsonObject,
  at: readonly string[],
  order: Order,
): PatchOp[] {
  const changed = keys(base).flatMap((k) =>
    has(target, k)
      ? diffSlot(slotOf(base, k), slotOf(target, k), [...at, k], order)
      : [op('remove', [...at, k])],
  )
  const added = keys(target)
    .filter((k) => !has(base, k))
    .map((k) => op('add', [...at, k], slotOf(target, k)))
  return [...changed, ...added]
}

function diffSlot(base: Slot, target: Slot, at: readonly string[], order: Order): PatchOp[] {
  if (identical(base, target, order)) return []
  const b = base.value
  const t = target.value
  if (isObject(b) && isObject(t) && (order === 'any' || keepsOrder(b, t)))
    return diffObject(b, t, at, order)
  if (isArray(b) && isArray(t)) {
    if (b.length === 0 && appendable(t))
      return t.map((_, i) => op('add', [...at, '-'], slotOf(t, i)))
    if (sameElements(b, t))
      return b.flatMap((x, i) =>
        diffSlot(slotOf(b, i), slotOf(t, i), [...at, idOf(x) ?? ''], order),
      )
  }
  return [op('replace', at, target)]
}

/**
 * `applyPatch(from, definitionPatch(from, to))` gives `to`: the same bytes under writeJson, or with the order 'any' the
 * same document with a key that came back last. That one stays small where a key goes back into the middle. Nothing is
 * changed.
 */
export function definitionPatch(
  from: JsonObject,
  to: JsonObject,
  { order = 'exact' }: { order?: Order } = {},
): DefinitionPatch {
  if (order === 'exact' && !keepsOrder(from, to)) {
    throw new RangeError(
      'the root keys of the target must follow the order of the base, others last',
    )
  }
  return { ops: diffObject(from, to, [], order) }
}
