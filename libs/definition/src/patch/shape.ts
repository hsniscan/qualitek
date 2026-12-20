/**
 * The shape of a patch, checked by hand before any op applies (decision 0006): an object with only `ops`, a list of
 * op objects with a known `op`, a string `path` starting with '/', `value` for add and replace and not for remove,
 * and `before` only on an add whose path ends in '/-'. `value` and `before` must be plain JSON (finite numbers,
 * strings, booleans, null, plain arrays and objects; no cycles, accessors or class instances) nested at most
 * MAX_VALUE_DEPTH levels. Every problem is reported, each with its op index.
 */
import { patchError } from '../errors.ts'
import type { DefinitionError } from '../errors.ts'
import { strRepr } from '../json/py.ts'
import { has, isArray, isObject, isString } from '../json/value.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { encodeSegment, parsePath } from './pointer.ts'
import { PATCH_OPS } from './types.ts'
import type { PatchOp, PatchOpName } from './types.ts'

export type ShapeResult =
  | { readonly ok: true; readonly ops: readonly PatchOp[] }
  | { readonly ok: false; readonly errors: readonly DefinitionError[] }

const OP_KEYS = new Set(['op', 'path', 'value', 'before'])

/** Deepest nesting of arrays and objects accepted in a patch value (decision 0006). */
export const MAX_VALUE_DEPTH = 200

function atText(at: readonly string[]): string {
  return at.length === 0 ? '(root)' : `/${at.map(encodeSegment).join('/')}`
}

function scalarProblem(v: unknown): string | undefined {
  switch (typeof v) {
    case 'number':
      return Number.isFinite(v) ? undefined : String(v)
    case 'undefined':
      return 'undefined'
    case 'function':
      return 'a function'
    case 'symbol':
      return 'a symbol'
    case 'bigint':
      return 'a bigint'
    default:
      return undefined
  }
}

function classProblem(v: object): string | undefined {
  const proto = Object.getPrototypeOf(v) as unknown
  const plain = Array.isArray(v) ? Array.prototype : Object.prototype
  if (proto === plain || (proto === null && !Array.isArray(v))) return undefined
  const name = (proto as { constructor?: { name?: unknown } } | null)?.constructor?.name
  return typeof name === 'string' && name !== ''
    ? `an object of class ${name}`
    : 'a non-plain object'
}

/** What is not plain JSON in `v`, and where (path segments inside the value); undefined when it is JSON. */
function jsonProblem(
  v: unknown,
  at: readonly string[],
  open: ReadonlySet<object>,
): { what: string; at: readonly string[] } | undefined {
  const scalar = scalarProblem(v)
  if (scalar !== undefined) return { what: scalar, at }
  if (typeof v !== 'object' || v === null) return undefined
  if (open.has(v)) return { what: 'a cycle', at }
  if (at.length >= MAX_VALUE_DEPTH)
    return { what: `nesting deeper than ${String(MAX_VALUE_DEPTH)} levels`, at }
  const cls = classProblem(v)
  if (cls !== undefined) return { what: cls, at }
  const inner = new Set(open).add(v)
  const keys = Array.isArray(v) ? Array.from(v.keys(), String) : Object.keys(v)
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(v, k)
    if (d === undefined || !('value' in d)) {
      if (d !== undefined) return { what: 'an accessor property', at: [...at, k] }
      const hole = jsonProblem(undefined, [...at, k], inner)
      if (hole !== undefined) return hole
      continue
    }
    const found = jsonProblem(d.value, [...at, k], inner)
    if (found !== undefined) return found
  }
  return undefined
}

function jsonValueProblems(op: JsonObject, where: string): DefinitionError[] {
  return (['value', 'before'] as const).flatMap((key) => {
    if (!has(op, key)) return []
    const found = jsonProblem(op[key], [], new Set())
    if (found === undefined) return []
    return [
      patchError(
        'patch.bad_value',
        where,
        `'${key}' is not plain JSON: ${found.what} at ${atText(found.at)}`,
      ),
    ]
  })
}

function isOpName(v: JsonValue | undefined): v is PatchOpName {
  return PATCH_OPS.some((name) => name === v)
}

function opWhere(index: number, op: JsonObject): string {
  const path = op['path']
  return isString(path) && parsePath(path).ok
    ? `ops[${String(index)}] ${path}`
    : `ops[${String(index)}]`
}

function pathProblems(path: JsonValue | undefined, where: string): DefinitionError[] {
  if (!isString(path)) return [patchError('patch.bad_path', where, "'path' must be a string")]
  const parsed = parsePath(path)
  return parsed.ok ? [] : [patchError('patch.bad_path', where, parsed.message)]
}

function valueProblems(op: JsonObject, where: string): DefinitionError[] {
  const name = op['op']
  if (name === 'remove' && has(op, 'value')) {
    return [patchError('patch.unexpected_value', where, "remove takes no 'value'")]
  }
  if ((name === 'add' || name === 'replace') && !has(op, 'value')) {
    return [patchError('patch.missing_value', where, `${name} needs a 'value'`)]
  }
  return []
}

function beforeProblems(op: JsonObject, where: string): DefinitionError[] {
  if (!has(op, 'before')) return []
  const path = op['path']
  if (op['op'] !== 'add' || !isString(path) || !path.endsWith('/-')) {
    return [
      patchError(
        'patch.unexpected_before',
        where,
        "'before' is only allowed on add into an array (path ending in '/-')",
      ),
    ]
  }
  const before = op['before']
  if (isObject(before) || isArray(before)) {
    return [
      patchError('patch.bad_before', where, "'before' must be an element id or a plain value"),
    ]
  }
  return []
}

function opProblems(op: JsonValue, index: number): DefinitionError[] {
  if (!isObject(op)) {
    return [patchError('patch.op_not_object', `ops[${String(index)}]`, 'an op must be an object')]
  }
  const where = opWhere(index, op)
  const unknown = Object.keys(op).filter((k) => !OP_KEYS.has(k))
  if (unknown.length > 0) {
    const names = unknown.map(strRepr).join(', ')
    return [
      patchError(
        'patch.unknown_key',
        where,
        `unknown op key(s) ${names}; allowed: op, path, value, before`,
      ),
    ]
  }
  if (!isOpName(op['op'])) {
    const got = isString(op['op'])
      ? `unknown op ${strRepr(op['op'])}`
      : "missing or non-string 'op'"
    return [
      patchError('patch.unknown_op', where, `${got}; expected one of ${PATCH_OPS.join(', ')}`),
    ]
  }
  const pathErrors = pathProblems(op['path'], where)
  if (pathErrors.length > 0) return pathErrors
  const json = jsonValueProblems(op, where)
  if (json.length > 0) return json
  return [...valueProblems(op, where), ...beforeProblems(op, where)]
}

function topProblems(patch: unknown): DefinitionError[] {
  if (!isObject(patch))
    return [patchError('patch.not_object', '', 'a patch must be an object with an ops list')]
  const unknown = Object.keys(patch).filter((k) => k !== 'ops')
  if (unknown.length > 0) {
    const names = unknown.map(strRepr).join(', ')
    return [
      patchError('patch.unknown_key', '', `unknown patch key(s) ${names}; a patch has only 'ops'`),
    ]
  }
  if (!has(patch, 'ops'))
    return [patchError('patch.missing_ops', '', "a patch needs an 'ops' list")]
  if (!isArray(patch['ops']))
    return [patchError('patch.ops_not_array', 'ops', "'ops' must be a list")]
  return []
}

export function checkPatchShape(patch: unknown): ShapeResult {
  const top = topProblems(patch)
  if (top.length > 0) return { ok: false, errors: top }
  const ops = (patch as { readonly ops: readonly JsonValue[] }).ops
  const errors = ops.flatMap((op, i) => opProblems(op, i))
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, ops: ops as unknown as readonly PatchOp[] }
}
