/**
 * Id checks (port of tools/id_checks.py): duplicate ids in every list of objects that carry an 'id' (the base
 * validator already checks a few lists by name; this generic walk covers every other such list), and id keys or
 * 'id' values containing whitespace or a control character (badIds).
 */
import { definitionSchema } from '../generated/schemas.ts'
import { compareStr, sortedStrings, strRepr } from '../json/py.ts'
import { arr, get, has, isArray, isObject, isString } from '../json/value.ts'
import type { JsonObject, JsonValue, Maybe } from '../json/value.ts'

const ALREADY_CHECKED = new Set(['project.parties', 'rules', 'schedules', 'scene.layers'])
const ALREADY_CHECKED_SUFFIXES = ['.items', '.steps', '.states']

function skip(path: string): boolean {
  return ALREADY_CHECKED.has(path) || ALREADY_CHECKED_SUFFIXES.some((s) => path.endsWith(s))
}

/** (location, duplicated ids) for each list whose object items repeat an 'id'. */
export function duplicateIds(node: JsonValue, path = '$'): [string, string[]][] {
  const out: [string, string[]][] = []
  if (isObject(node)) {
    for (const [k, x] of Object.entries(node))
      out.push(...duplicateIds(x, path === '$' ? k : `${path}.${k}`))
  } else if (isArray(node)) {
    const ids = node.flatMap((x) => (isObject(x) && isString(x['id']) ? [x['id']] : []))
    const seen = new Set<string>()
    const dup = new Set<string>()
    for (const id of ids) {
      if (seen.has(id)) dup.add(id)
      seen.add(id)
    }
    if (dup.size > 0 && !skip(path)) out.push([path, sortedStrings(dup)])
    node.forEach((x, i) => out.push(...duplicateIds(x, `${path}[${String(i)}]`)))
  }
  return out
}

// ----------------------------------------------------------------------------- id characters
// Port of tools/id_checks.py bad_ids. The schema's id pattern is applied with Python re.search semantics, whose '$'
// also matches before a final newline, so 'read_only\n' passes it. No id key and no 'id' value may contain
// whitespace or a control character. Id keys are the keys of objects whose schema has
// "propertyNames": {"$ref": "#/$defs/id"} (found by walking the definition schema along the data, through $ref,
// allOf/anyOf/oneOf and then/else); 'id' values are the string values of every 'id' key.
/* eslint-disable no-control-regex -- control characters are exactly what this check looks for */
const BAD_ID_CHAR =
  /[\u0000-\u0020\u007f-\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]/u
/* eslint-enable no-control-regex */

export function badIdMessage(id: string): string {
  return `id ${strRepr(id)} contains whitespace or a control character`
}

function child(path: string, k: string): string {
  return path === '$' ? k : `${path}.${k}`
}

function resolveRef(root: JsonValue, ref: string): Maybe {
  return ref
    .slice(2)
    .split('/')
    .reduce<Maybe>((node, t) => get(node, t.replaceAll('~1', '/').replaceAll('~0', '~')), root)
}

function isIdNames(s: Maybe): boolean {
  return isObject(s) && Object.keys(s).length === 1 && s['$ref'] === '#/$defs/id'
}

interface Walk {
  readonly root: JsonValue
  readonly seen: Map<object, Set<object>>
  readonly found: Map<string, [string, string]>
}

function addFound(w: Walk, where: string, id: string): void {
  w.found.set(JSON.stringify([where, id]), [where, id])
}

function subSchemas(schema: JsonObject, root: JsonValue): Maybe[] {
  const ref = schema['$ref']
  return [
    isString(ref) && ref.startsWith('#/') ? resolveRef(root, ref) : undefined,
    ...arr(schema['allOf']),
    ...arr(schema['anyOf']),
    ...arr(schema['oneOf']),
    schema['then'],
    schema['else'],
  ]
}

function idKeys(w: Walk, node: JsonValue, schema: Maybe, path: string): void {
  if (!(isObject(node) || isArray(node)) || !isObject(schema)) return
  const done = w.seen.get(node) ?? new Set<object>()
  if (done.has(schema)) return
  w.seen.set(node, done.add(schema))
  for (const sub of subSchemas(schema, w.root)) idKeys(w, node, sub, path)
  if (isArray(node)) {
    node.forEach((x, i) => {
      idKeys(w, x, get(schema, 'items'), `${path}[${String(i)}]`)
    })
    return
  }
  if (isIdNames(get(schema, 'propertyNames'))) {
    for (const k of Object.keys(node)) if (BAD_ID_CHAR.test(k)) addFound(w, path, k)
  }
  const props = get(schema, 'properties')
  const extra = get(schema, 'additionalProperties')
  for (const [k, v] of Object.entries(node)) {
    idKeys(w, v, has(props, k) ? get(props, k) : extra, child(path, k))
  }
}

function idValues(w: Walk, node: JsonValue, path: string): void {
  if (isObject(node)) {
    const v = get(node, 'id')
    if (isString(v) && BAD_ID_CHAR.test(v)) addFound(w, path, v)
    for (const [k, x] of Object.entries(node)) idValues(w, x, child(path, k))
  } else if (isArray(node)) {
    node.forEach((x, i) => {
      idValues(w, x, `${path}[${String(i)}]`)
    })
  }
}

/** Sorted (location, id) for each id key or 'id' value with whitespace or a control character. */
export function badIds(d: JsonValue, schema: JsonValue = definitionSchema): [string, string][] {
  const w: Walk = { root: schema, seen: new Map(), found: new Map() }
  idKeys(w, d, schema, '$')
  idValues(w, d, '$')
  return [...w.found.values()].sort((a, b) => compareStr(a[0], b[0]) || compareStr(a[1], b[1]))
}
