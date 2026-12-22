/**
 * JSON Schema draft 2020-12 validation for the keywords the Qualitek schemas use, with the error stream of
 * python-jsonschema 4.x (`Draft202012Validator.iter_errors`): same keyword order (the schema's key order),
 * same messages (Python repr of instances), same `oneOf`/`anyOf` context errors and the same
 * `unevaluatedProperties` evaluation. Unsupported keywords throw, so a schema change cannot be silently ignored.
 */
import { canonicalJson } from '../json/canonical.ts'
import { isIntegralFloat } from '../json/float-marks.ts'
import { compareStr, pyStr, repr, strRepr } from '../json/py.ts'
import { isArray, isObject } from '../json/value.ts'
import type { JsonArray, JsonObject, JsonValue } from '../json/value.ts'

export type PathItem = string | number

export interface SchemaError {
  readonly path: readonly PathItem[]
  readonly keyword: string
  readonly message: string
  readonly context: readonly SchemaError[]
}

/** Keywords without a validation effect (annotations and branches read by 'if'). */
const ANNOTATIONS = new Set([
  '$schema',
  '$id',
  '$defs',
  '$comment',
  'title',
  'description',
  'default',
  'examples',
  'then',
  'else',
  'format',
  'deprecated',
  'readOnly',
  'writeOnly',
])

/** One instance being validated: its value, path, and whether it was written as an integral float. */
interface Node {
  readonly value: JsonValue
  readonly path: readonly PathItem[]
  readonly asFloat: boolean
  /** Reached by a path-adding descend; python-jsonschema drops that last path item for a `false` schema. */
  readonly fresh?: boolean
}

type Schema = JsonValue

interface Ctx {
  readonly registry: ReadonlyMap<string, JsonObject>
  readonly base: string
  /** Stop at the first error (is_valid). */
  readonly firstOnly: boolean
}

export class UnsupportedSchemaError extends Error {
  override readonly name = 'UnsupportedSchemaError'
}

function err(node: Node, keyword: string, message: string, context: readonly SchemaError[] = []): SchemaError {
  return { path: node.path, keyword, message, context }
}

function child(node: Node, key: PathItem): Node {
  const container = node.value as JsonObject | JsonArray
  const value = (container as Record<PathItem, JsonValue>)[key] as JsonValue
  return { value, path: [...node.path, key], asFloat: isIntegralFloat(container, key), fresh: true }
}

function show(node: Node): string {
  return repr(node.value, node.asFloat)
}

// ----------------------------------------------------------------------------- equality and types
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

function isType(v: JsonValue, type: string): boolean {
  switch (type) {
    case 'object':
      return isObject(v)
    case 'array':
      return isArray(v)
    case 'string':
      return typeof v === 'string'
    case 'number':
      return typeof v === 'number'
    case 'integer':
      return typeof v === 'number' && Number.isInteger(v)
    case 'boolean':
      return typeof v === 'boolean'
    case 'null':
      return v === null
    default:
      throw new UnsupportedSchemaError(`unknown type '${type}'`)
  }
}

function codePointLength(s: string): number {
  return Array.from(s).length
}

/** Python `re.search` for the simple patterns used in the schemas ('$' also matches before a final newline). */
function search(pattern: string, s: string): boolean {
  const js = pattern.replace(/\$$/, '(?:$|(?=\\n$))')
  return new RegExp(js, 'u').test(s)
}

// ----------------------------------------------------------------------------- references
function resolvePointer(doc: JsonValue, pointer: string): JsonValue {
  let cur: JsonValue = doc
  for (const raw of pointer.split('/').slice(1)) {
    const token = decodeURIComponent(raw).replaceAll('~1', '/').replaceAll('~0', '~')
    if (isObject(cur) && Object.hasOwn(cur, token)) cur = cur[token] as JsonValue
    else if (isArray(cur) && /^\d+$/.test(token) && Number(token) < cur.length)
      cur = cur[Number(token)] as JsonValue
    else throw new UnsupportedSchemaError(`unresolvable JSON pointer '${pointer}'`)
  }
  return cur
}

function resolveRef(ctx: Ctx, ref: string): { schema: Schema; base: string } {
  const url = new URL(ref, ctx.base)
  const fragment = decodeURIComponent(url.hash.replace(/^#/, ''))
  url.hash = ''
  const base = url.href
  const doc = ctx.registry.get(base)
  if (doc === undefined) throw new UnsupportedSchemaError(`unresolvable reference '${ref}'`)
  return { schema: fragment === '' ? doc : resolvePointer(doc, fragment), base }
}

// ----------------------------------------------------------------------------- core
function descend(ctx: Ctx, node: Node, schema: Schema): SchemaError[] {
  if (schema === true) return []
  if (schema === false) {
    const at = node.fresh === true ? { ...node, path: node.path.slice(0, -1) } : node
    return [err(at, 'false', `False schema does not allow ${show(node)}`)]
  }
  if (!isObject(schema)) throw new UnsupportedSchemaError('schema must be an object or a boolean')
  if (node.fresh === true) return descend(ctx, { ...node, fresh: false }, schema)
  const out: SchemaError[] = []
  for (const [keyword, value] of Object.entries(schema)) {
    if (ANNOTATIONS.has(keyword)) continue
    const run = KEYWORDS[keyword]
    if (run === undefined) throw new UnsupportedSchemaError(`unsupported keyword '${keyword}'`)
    out.push(...run(ctx, node, value, schema))
    if (ctx.firstOnly && out.length > 0) return out
  }
  return out
}

function isValid(ctx: Ctx, node: Node, schema: Schema): boolean {
  return descend({ ...ctx, firstOnly: true }, node, schema).length === 0
}

type Keyword = (ctx: Ctx, node: Node, value: JsonValue, schema: JsonObject) => SchemaError[]

function forEachChild(ctx: Ctx, nodes: readonly Node[], schema: Schema): SchemaError[] {
  const out: SchemaError[] = []
  for (const n of nodes) {
    out.push(...descend(ctx, n, schema))
    if (ctx.firstOnly && out.length > 0) break
  }
  return out
}

function extrasMsg(extras: readonly string[]): [string, string] {
  return [extras.map(strRepr).join(', '), extras.length === 1 ? 'was' : 'were']
}

function sizeMessage(n: number, emptyWord: string, otherWord: string, limit: number): string {
  return limit === n ? emptyWord : otherWord
}

const KEYWORDS: Readonly<Record<string, Keyword>> = {
  $ref: (ctx, node, ref) => {
    const r = resolveRef(ctx, pyStr(ref))
    return descend({ ...ctx, base: r.base }, node, r.schema)
  },
  type: (_ctx, node, types) => {
    const list = typeof types === 'string' ? [types] : (types as string[])
    if (list.some((t) => isType(node.value, t))) return []
    return [err(node, 'type', `${show(node)} is not of type ${list.map(strRepr).join(', ')}`)]
  },
  required: (_ctx, node, required) => {
    if (!isObject(node.value)) return []
    const o = node.value
    return (required as string[])
      .filter((p) => !Object.hasOwn(o, p))
      .map((p) => err(node, 'required', `${strRepr(p)} is a required property`))
  },
  properties: (ctx, node, props) => {
    if (!isObject(node.value)) return []
    const o = node.value
    const nodes = Object.keys(props as JsonObject)
      .filter((p) => Object.hasOwn(o, p))
      .map((p) => ({ node: child(node, p), schema: (props as JsonObject)[p] as Schema }))
    const out: SchemaError[] = []
    for (const x of nodes) {
      out.push(...descend(ctx, x.node, x.schema))
      if (ctx.firstOnly && out.length > 0) break
    }
    return out
  },
  additionalProperties: (ctx, node, ap, schema) => {
    if (!isObject(node.value)) return []
    if (Object.hasOwn(schema, 'patternProperties')) throw new UnsupportedSchemaError('patternProperties')
    const props = isObject(schema['properties']) ? schema['properties'] : {}
    const extras = Object.keys(node.value).filter((k) => !Object.hasOwn(props, k))
    if (isObject(ap)) return forEachChild(ctx, extras.map((k) => child(node, k)), ap)
    if (ap === false && extras.length > 0) {
      const [joined, verb] = extrasMsg([...extras].sort(compareStr))
      return [err(node, 'additionalProperties', `Additional properties are not allowed (${joined} ${verb} unexpected)`)]
    }
    return []
  },
  items: (ctx, node, items, schema) => {
    if (!isArray(node.value)) return []
    if (Object.hasOwn(schema, 'prefixItems') || typeof items === 'boolean') {
      throw new UnsupportedSchemaError('prefixItems / boolean items')
    }
    return forEachChild(ctx, node.value.map((_, i) => child(node, i)), items)
  },
  const: (_ctx, node, c) =>
    jsonEqual(node.value, c) ? [] : [err(node, 'const', `${repr(c)} was expected`)],
  enum: (_ctx, node, enums) =>
    (enums as JsonArray).some((e) => jsonEqual(e, node.value))
      ? []
      : [err(node, 'enum', `${show(node)} is not one of ${repr(enums)}`)],
  propertyNames: (ctx, node, sub) => {
    if (!isObject(node.value)) return []
    const names = Object.keys(node.value).map((k) => ({ value: k, path: node.path, asFloat: false }))
    return forEachChild(ctx, names, sub)
  },
  minProperties: (_ctx, node, n) => {
    if (!isObject(node.value) || Object.keys(node.value).length >= Number(n)) return []
    const word = sizeMessage(1, 'should be non-empty', 'does not have enough properties', Number(n))
    return [err(node, 'minProperties', `${show(node)} ${word}`)]
  },
  maxProperties: (_ctx, node, n) => {
    if (!isObject(node.value) || Object.keys(node.value).length <= Number(n)) return []
    const word = sizeMessage(0, 'is expected to be empty', 'has too many properties', Number(n))
    return [err(node, 'maxProperties', `${show(node)} ${word}`)]
  },
  pattern: (_ctx, node, p) =>
    typeof node.value === 'string' && !search(pyStr(p), node.value)
      ? [err(node, 'pattern', `${show(node)} does not match ${strRepr(pyStr(p))}`)]
      : [],
  minLength: (_ctx, node, n) => {
    if (typeof node.value !== 'string' || codePointLength(node.value) >= Number(n)) return []
    const word = sizeMessage(1, 'should be non-empty', 'is too short', Number(n))
    return [err(node, 'minLength', `${show(node)} ${word}`)]
  },
  maxLength: (_ctx, node, n) => {
    if (typeof node.value !== 'string' || codePointLength(node.value) <= Number(n)) return []
    const word = sizeMessage(0, 'is expected to be empty', 'is too long', Number(n))
    return [err(node, 'maxLength', `${show(node)} ${word}`)]
  },
  minItems: (_ctx, node, n) => {
    if (!isArray(node.value) || node.value.length >= Number(n)) return []
    const word = sizeMessage(1, 'should be non-empty', 'is too short', Number(n))
    return [err(node, 'minItems', `${show(node)} ${word}`)]
  },
  maxItems: (_ctx, node, n) => {
    if (!isArray(node.value) || node.value.length <= Number(n)) return []
    const word = sizeMessage(0, 'is expected to be empty', 'is too long', Number(n))
    return [err(node, 'maxItems', `${show(node)} ${word}`)]
  },
  uniqueItems: (_ctx, node, u) => {
    if (u !== true || !isArray(node.value)) return []
    // a set, not every item with every other: a list from a request can be long (decision 0014 §15)
    const dup = new Set(node.value.map(canonicalJson)).size < node.value.length
    return dup ? [err(node, 'uniqueItems', `${show(node)} has non-unique elements`)] : []
  },
  minimum: (_ctx, node, m) =>
    typeof node.value === 'number' && node.value < Number(m)
      ? [err(node, 'minimum', `${show(node)} is less than the minimum of ${repr(m)}`)]
      : [],
  maximum: (_ctx, node, m) =>
    typeof node.value === 'number' && node.value > Number(m)
      ? [err(node, 'maximum', `${show(node)} is greater than the maximum of ${repr(m)}`)]
      : [],
  allOf: (ctx, node, subs) => {
    const out: SchemaError[] = []
    for (const s of subs as JsonArray) {
      out.push(...descend(ctx, node, s))
      if (ctx.firstOnly && out.length > 0) break
    }
    return out
  },
  anyOf: (ctx, node, subs) => {
    const all: SchemaError[] = []
    for (const s of subs as JsonArray) {
      const errs = descend({ ...ctx, firstOnly: false }, node, s)
      if (errs.length === 0) return []
      all.push(...errs)
    }
    return [err(node, 'anyOf', `${show(node)} is not valid under any of the given schemas`, all)]
  },
  oneOf: (ctx, node, subs) => oneOf(ctx, node, subs as JsonArray),
  not: (ctx, node, sub) =>
    isValid(ctx, node, sub)
      ? [err(node, 'not', `${show(node)} should not be valid under ${repr(sub)}`)]
      : [],
  if: (ctx, node, sub, schema) => {
    if (isValid(ctx, node, sub)) {
      return Object.hasOwn(schema, 'then') ? descend(ctx, node, schema['then'] as Schema) : []
    }
    return Object.hasOwn(schema, 'else') ? descend(ctx, node, schema['else'] as Schema) : []
  },
  unevaluatedProperties: (ctx, node, sub, schema) => unevaluated(ctx, node, sub, schema),
}

function oneOf(ctx: Ctx, node: Node, subs: JsonArray): SchemaError[] {
  const all: SchemaError[] = []
  let first = -1
  for (const [i, s] of subs.entries()) {
    const errs = descend({ ...ctx, firstOnly: false }, node, s)
    if (errs.length === 0) {
      first = i
      break
    }
    all.push(...errs)
  }
  if (first < 0) {
    return [err(node, 'oneOf', `${show(node)} is not valid under any of the given schemas`, all)]
  }
  const more = subs.slice(first + 1).filter((s) => isValid(ctx, node, s))
  if (more.length === 0) return []
  const reprs = [...more, subs[first] as JsonValue].map((s) => repr(s)).join(', ')
  return [err(node, 'oneOf', `${show(node)} is valid under each of ${reprs}`)]
}

// ----------------------------------------------------------------------------- unevaluatedProperties
function evaluatedKeys(ctx: Ctx, node: Node, schema: Schema): Set<string> {
  const out = new Set<string>()
  if (!isObject(schema) || !isObject(node.value)) return out
  const inst = node.value
  const addAll = (keys: Iterable<string>): void => {
    for (const k of keys) out.add(k)
  }
  if (typeof schema['$ref'] === 'string') {
    const r = resolveRef(ctx, schema['$ref'])
    addAll(evaluatedKeys({ ...ctx, base: r.base }, node, r.schema))
  }
  const props = schema['properties']
  if (isObject(props)) addAll(Object.keys(props).filter((k) => Object.hasOwn(inst, k)))
  for (const kw of ['additionalProperties', 'unevaluatedProperties']) {
    if (!Object.hasOwn(schema, kw)) continue
    const sub = schema[kw] as Schema
    addAll(Object.keys(inst).filter((k) => isValid(ctx, child(node, k), sub)))
  }
  for (const kw of ['allOf', 'oneOf', 'anyOf']) {
    for (const sub of isArray(schema[kw]) ? schema[kw] : []) {
      if (isValid(ctx, node, sub)) addAll(evaluatedKeys(ctx, node, sub))
    }
  }
  if (Object.hasOwn(schema, 'if')) {
    if (isValid(ctx, node, schema['if'] as Schema)) {
      addAll(evaluatedKeys(ctx, node, schema['if'] as Schema))
      if (Object.hasOwn(schema, 'then')) addAll(evaluatedKeys(ctx, node, schema['then'] as Schema))
    } else if (Object.hasOwn(schema, 'else')) {
      addAll(evaluatedKeys(ctx, node, schema['else'] as Schema))
    }
  }
  return out
}

function unevaluated(ctx: Ctx, node: Node, sub: JsonValue, schema: JsonObject): SchemaError[] {
  if (!isObject(node.value)) return []
  if (sub !== false) throw new UnsupportedSchemaError('unevaluatedProperties other than false')
  const evaluated = evaluatedKeys(ctx, node, schema)
  const extras = Object.keys(node.value).filter((k) => !evaluated.has(k))
  if (extras.length === 0) return []
  const [joined, verb] = extrasMsg(extras.sort(compareStr))
  return [err(node, 'unevaluatedProperties', `Unevaluated properties are not allowed (${joined} ${verb} unexpected)`)]
}

// ----------------------------------------------------------------------------- entry point
/** All errors of `instance` against the schema registered as `rootUri`, in python-jsonschema order. */
export function schemaErrors(
  registry: ReadonlyMap<string, JsonObject>,
  rootUri: string,
  instance: JsonValue,
  instanceIsFloat = false,
): SchemaError[] {
  const root = registry.get(rootUri)
  if (root === undefined) throw new UnsupportedSchemaError(`unknown schema '${rootUri}'`)
  const ctx: Ctx = { registry, base: rootUri, firstOnly: false }
  return descend(ctx, { value: instance, path: [], asFloat: instanceIsFloat }, root)
}
