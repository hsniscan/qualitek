/**
 * The install patch (decision 0012 §4): a generic diff from EMPTY_INSTALL_BASE to a definition, in the patch format
 * of decision 0006. It knows no package, module or record type. Rules, walking the base in key order:
 * - a key in the target but not the base is added whole; a key in the base but not the target is removed;
 * - two objects are descended into, unless adding the new keys at the end would give a different key order than
 *   the target's (then the object is replaced whole, so replaying the patch gives the same bytes);
 * - an empty base array gets the target's elements appended one by one ('/-'), unless the patch format could not
 *   append them in that order (an element without a unique id after elements addressed by id): replaced whole;
 * - any other difference (value, type, float mark, key order) is a replace.
 * The root cannot be replaced, so the target's root keys must already be in the order the replay gives: the base's
 * keys in base order, then any other keys. composeProject writes them so; any other order is a RangeError.
 * Op values are the target's own values (shared, not copied); integral floats keep their mark on the op.
 */
import { isIntegralFloat, markFloats } from '../json/float-marks.ts'
import { has, isArray, isObject, keys } from '../json/value.ts'
import type { JsonArray, JsonObject, JsonValue } from '../json/value.ts'
import { idOf } from '../patch/arrays.ts'
import { encodeSegment } from '../patch/pointer.ts'
import type { DefinitionPatch, PatchOp, PatchOpName } from '../patch/types.ts'
import { EMPTY_INSTALL_BASE } from './base.ts'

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

/** Same value, same key order and same float marks (what writeJson would print the same). */
function identical(a: Slot, b: Slot): boolean {
  const x = a.value
  const y = b.value
  if (isArray(x)) {
    return (
      isArray(y) &&
      x.length === y.length &&
      x.every((_, i) => identical(slotOf(x, i), slotOf(y, i)))
    )
  }
  if (isObject(x)) {
    const kx = keys(x)
    const ky = keys(y)
    return (
      isObject(y) &&
      kx.length === ky.length &&
      kx.every((k, i) => k === ky[i] && identical(slotOf(x, k), slotOf(y, k)))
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

function diffObject(base: JsonObject, target: JsonObject, at: readonly string[]): PatchOp[] {
  const changed = keys(base).flatMap((k) =>
    has(target, k)
      ? diffSlot(slotOf(base, k), slotOf(target, k), [...at, k])
      : [op('remove', [...at, k])],
  )
  const added = keys(target)
    .filter((k) => !has(base, k))
    .map((k) => op('add', [...at, k], slotOf(target, k)))
  return [...changed, ...added]
}

function diffSlot(base: Slot, target: Slot, at: readonly string[]): PatchOp[] {
  if (identical(base, target)) return []
  const b = base.value
  const t = target.value
  if (isObject(b) && isObject(t) && keepsOrder(b, t)) return diffObject(b, t, at)
  if (isArray(b) && b.length === 0 && isArray(t) && appendable(t)) {
    return t.map((_, i) => op('add', [...at, '-'], slotOf(t, i)))
  }
  return [op('replace', at, target)]
}

/**
 * The patch that turns EMPTY_INSTALL_BASE into `definition`: `applyPatch(EMPTY_INSTALL_BASE, installPatch(d))`
 * gives `d` (the same bytes under writeJson). The input is not changed; op values are shared with it.
 * Precondition: the root keys of `definition` that the base has come first, in the base's order. Throws RangeError
 * otherwise, because no patch can reorder the root.
 */
export function installPatch(definition: JsonObject): DefinitionPatch {
  if (!keepsOrder(EMPTY_INSTALL_BASE, definition)) {
    throw new RangeError(
      'the root keys of the definition must follow the order of the empty install base, other keys last',
    )
  }
  return { ops: diffObject(EMPTY_INSTALL_BASE, definition, []) }
}
