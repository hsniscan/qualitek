/**
 * The three ops of decision 0006 applied in order to an immutable JSON value. Each op sees the result of the ones
 * before it; the first op that cannot apply stops everything and is the only error returned.
 */
import { patchError } from '../errors.ts'
import type { DefinitionError } from '../errors.ts'
import { deepCopy } from '../json/copy.ts'
import { isIntegralFloat } from '../json/float-marks.ts'
import { has, isArray, isObject } from '../json/value.ts'
import type { JsonArray, JsonObject, JsonPrimitive, JsonValue } from '../json/value.ts'
import {
  arrayKind,
  findElement,
  idOf,
  noAddressingMessage,
  rebuild,
  slotsOf,
  valueText,
} from './arrays.ts'
import { parsePath } from './pointer.ts'
import { done, problem } from './types.ts'
import type { PatchOp, Step } from './types.ts'
import { arrayWith, missingKey, objectWith, typeName, updateAt } from './walk.ts'
import type { Insert, Leaf } from './walk.ts'

export type OpsResult =
  | { readonly ok: true; readonly value: JsonValue }
  | { readonly ok: false; readonly errors: readonly DefinitionError[] }

function notContainer(node: JsonValue, seg: string, where: string): Step<never> {
  return problem(
    'patch.not_container',
    `${where} is a ${typeName(node)}, not an object or array; cannot address '${seg}'`,
  )
}

/** For an array addressed by id: the new element must carry an id no other element has. */
function checkId(a: JsonArray, value: JsonValue, where: string, keep?: string): Step<null> {
  const id = idOf(value)
  if (id === undefined) {
    return problem(
      'patch.element_needs_id',
      `elements of ${where} are addressed by id; the element needs a string 'id'`,
    )
  }
  if (id !== keep && a.some((x) => idOf(x) === id)) {
    return problem('patch.exists', `an element with id '${id}' already exists in ${where}`)
  }
  return done(null)
}

function insertIndex(a: JsonArray, before: JsonPrimitive | undefined, where: string): Step<number> {
  if (before === undefined) return done(a.length)
  if (arrayKind(a) === 'other')
    return problem('patch.no_element_addressing', noAddressingMessage(where))
  return findElement(a, valueText(before), where)
}

function append(
  a: JsonArray,
  ins: Insert,
  before: JsonPrimitive | undefined,
  where: string,
): Step<JsonValue> {
  if (arrayKind(a) === 'ids') {
    const ok = checkId(a, ins.value, where)
    if (!ok.ok) return ok
  }
  const at = insertIndex(a, before, where)
  if (!at.ok) return at
  const slots = slotsOf(a)
  return done(rebuild(a, [...slots.slice(0, at.value), ins, ...slots.slice(at.value)]))
}

function addLeaf(ins: Insert, before: JsonPrimitive | undefined): Leaf {
  return (node, seg, where) => {
    if (isArray(node)) {
      if (seg !== '-') {
        return problem(
          'patch.add_needs_append',
          `add into the array ${where} appends with '-' (optionally with 'before'), not '${seg}'`,
        )
      }
      return append(node, ins, before, where)
    }
    if (!isObject(node)) return notContainer(node, seg, where)
    if (seg === '-') {
      return problem(
        'patch.bad_append',
        `'-' appends to an array, but ${where} is an object; add with the new key as the last segment`,
      )
    }
    if (before !== undefined) {
      return problem(
        'patch.bad_before',
        `'before' only applies to add into an array; ${where} is an object`,
      )
    }
    if (has(node, seg)) {
      return problem(
        'patch.exists',
        `key '${seg}' already exists in ${where}; use replace to change it`,
      )
    }
    return done(objectWith(node, seg, ins))
  }
}

function replaceLeaf(ins: Insert): Leaf {
  return (node, seg, where) => {
    if (isArray(node)) {
      const found = findElement(node, seg, where)
      if (!found.ok) return found
      if (arrayKind(node) === 'ids') {
        const ok = checkId(node, ins.value, where, seg)
        if (!ok.ok) return ok
      }
      return done(arrayWith(node, found.value, ins))
    }
    if (!isObject(node)) return notContainer(node, seg, where)
    return has(node, seg) ? done(objectWith(node, seg, ins)) : missingKey(node, seg, where)
  }
}

const removeLeaf: Leaf = (node, seg, where) => {
  if (isArray(node)) {
    const found = findElement(node, seg, where)
    if (!found.ok) return found
    return done(
      rebuild(
        node,
        slotsOf(node).filter((x) => x.src !== found.value),
      ),
    )
  }
  if (!isObject(node)) return notContainer(node, seg, where)
  return has(node, seg) ? done(objectWith(node, seg, undefined)) : missingKey(node, seg, where)
}

function leafFor(op: PatchOp): Leaf {
  if (op.op === 'remove') return removeLeaf
  const value = op.value ?? null
  const ins: Insert = {
    value: deepCopy(value),
    asFloat: isIntegralFloat(op as unknown as JsonObject, 'value'),
  }
  return op.op === 'add' ? addLeaf(ins, op.before) : replaceLeaf(ins)
}

/** Apply one op whose shape is already checked (see shape.ts). */
export function applyOp(root: JsonValue, op: PatchOp): Step<JsonValue> {
  const parsed = parsePath(op.path)
  if (!parsed.ok) return problem('patch.bad_path', parsed.message)
  return updateAt(root, parsed.segments, 0, leafFor(op))
}

/** Apply the ops in order; nothing of the input changes, and the first failing op is the only error. */
export function applyOps(root: JsonValue, ops: readonly PatchOp[]): OpsResult {
  let current = root
  for (const [i, op] of ops.entries()) {
    const step = applyOp(current, op)
    if (!step.ok)
      return {
        ok: false,
        errors: [patchError(step.code, `ops[${String(i)}] ${op.path}`, step.message)],
      }
    current = step.value
  }
  return { ok: true, value: current }
}
