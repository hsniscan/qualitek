/** Every place of the schema where a name, a path or a text can stand, for the tests of what can name a field. */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, has, isObject, keys, str } from '@qualitek/definition/json'
import { readJson } from '../support.ts'

const schema = readJson('schema', 'definition.schema.json') as JsonObject
const defs = schema['$defs'] as JsonObject

/** Looked into once, wherever they stand: a condition can be in a condition, and a field in a field. */
const APART = ['condition', 'expression', 'field', 'recipients']
/** Ends of the way: names and paths. */
const NAMES = ['id', 'path', 'column', 'field_ref', 'value']
/** Texts to read, and the names of modules, packages and settings. */
const NEVER = ['module_ref', 'package_ref', 'setting_ref', 'label', 'semver']
/** What a value is compared by. */
const OPERATORS = ['is', 'is_not', 'in', 'gt', 'gte', 'lt', 'lte', 'contains', 'shares']

/** They bound what stands there and do not say what it is. */
const BOUNDS = ['description', 'minItems', 'maxItems', 'uniqueItems', 'minProperties', 'default']

const refOf = (node: JsonValue): string | undefined => str(get(node, '$ref'))?.split('/').at(-1)

/** `isApart`: the node is what is looked into, not a place where one stands. */
function walk(node: JsonValue, at: readonly string[], inside: readonly string[]): string[] {
  if (!isObject(node)) return []
  const here = at.join('/')
  const def = refOf(node)
  if (def !== undefined) {
    if (NEVER.includes(def) || inside.includes(def)) return []
    if (NAMES.includes(def) || APART.includes(def)) return [here]
    const beside = Object.fromEntries(entries(node).filter(([key]) => key !== '$ref'))
    const isMore = keys(beside).some((key) => !BOUNDS.includes(key))
    const named = walk(defs[def] as JsonValue, at, [...inside, def])
    return isMore ? [...named, ...walk(beside, at, inside)] : named
  }
  const isText = [get(node, 'type')].flat().includes('string')
  const isOpen = !has(node, 'enum') && !has(node, 'const')
  // a schema that says nothing takes anything
  const isAnything = keys(node).every((key) => key === 'description')
  const parts = ['oneOf', 'anyOf', 'allOf'].flatMap((key) => arr(get(node, key)))
  const values = get(node, 'additionalProperties')
  const isMap = isObject(values)
  const properties = get(node, 'properties')
  const compares = has(properties, 'is')
  const items = get(node, 'items')
  const isList = get(node, 'type') === 'array'
  return [
    ...((isText && isOpen) || isAnything ? [here] : []),
    ...[...parts, get(node, 'then') ?? null].flatMap((part) => walk(part, at, inside)),
    ...entries(properties).flatMap(([key, one]) =>
      walk(one, [...at, compares && OPERATORS.includes(key) ? '{operator}' : key], inside),
    ),
    ...(isMap ? [`${here}/{keys}`, ...walk(values, [...at, '*'], inside)] : []),
    ...(items === undefined ? (isList ? [`${here}/*`] : []) : walk(items, [...at, '*'], inside)),
  ]
}

/** The branch of a view tells its type, which the place says: 'columns' is a list in one and a path in another. */
const ofViews = arr(get(defs['view'], 'allOf')).flatMap((branch) => {
  const type = str(get(get(get(get(branch, 'if'), 'properties'), 'type'), 'const')) ?? ''
  return walk(get(branch, 'then') ?? null, [`views:${type}`, '*'], ['view'])
})
const sections = entries(schema['properties']).filter(([section]) => section !== 'views')

const isValueList = (at: string): boolean => at.endsWith('{operator}/*')

/** As CLEANED_PLACES writes them. */
export const schemaPlaces: readonly string[] = [
  ...new Set(
    [
      ...sections.flatMap(([section, node]) => walk(node, [section], [])),
      ...ofViews,
      ...APART.flatMap((def) => walk(defs[def] as JsonValue, [def], [])),
    ].map((at) => (isValueList(at) ? at.slice(0, -2) : at)),
  ),
].sort()
