// The names a definition gives its own parts, by their address (decision 0014 §15): "the step 'X' of
// the workflow 'Y'" for a duty, a refusal of the validator or a field. The page shows them and never
// walks the definition itself.
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get, isArray, isObject } from '@qualitek/definition/json'

export type Label = Readonly<Record<string, string>>
type Node = JsonValue | undefined

const isText = (value: JsonValue): value is string => typeof value === 'string'

/** Among fields that have names of their own, one could be called `label`: only text is a label. */
export function labelOf(node: Node): Label | null {
  const label = get(node, 'label')
  if (!isObject(label)) return null
  const texts = Object.entries(label)
  return texts.length > 0 && texts.every(([, text]) => isText(text)) ? (label as Label) : null
}

/** An element of a list goes by its id, or by its place when it has none. */
const step = (node: Node, name: string): Node =>
  isArray(node)
    ? (node.find((item) => get(item, 'id') === name) ?? node[Number(name)])
    : get(node, name)

/** A field as a role's list names it: `field`, `group`, `group.field` or `link.extra_field`. */
export function fieldNode(definition: JsonObject, type: string, path: string): Node {
  const recordType = get(get(definition, 'record_types'), type)
  const [head = '', part] = path.split('.')
  const field = get(get(recordType, 'fields'), head) ?? get(get(recordType, 'field_groups'), head)
  if (part === undefined) return field
  const parts = ['through', 'columns', 'fields'].map((name) => get(get(field, name), part))
  return parts.find((found) => found !== undefined)
}

const FIELD_LISTS = ['hidden_fields', 'readonly_fields', 'visible_fields', 'records']

/** Inside a role the record types and fields are only named: their labels are at the type. */
function insideRole(
  definition: JsonObject,
  [role, list, type, ...path]: readonly string[],
): Node[] {
  const own = get(get(definition, 'roles'), role ?? '')
  if (list === undefined || type === undefined || !FIELD_LISTS.includes(list)) return [own]
  const field = path.length > 0 ? fieldNode(definition, type, path.join('.')) : undefined
  return [own, get(get(definition, 'record_types'), type), field]
}

/**
 * The labels on the way to an address, from the outside in. The address is one of the engine
 * (`/workflows/x/steps/y/approve_roles`) or of the validator (`workflows.x.steps.y`, `$.roles.x`).
 * What has no label, or is not there, is left out.
 */
export function labelsAt(definition: JsonObject, at: string): readonly Label[] {
  const names = at.split(at.startsWith('/') ? '/' : '.').filter((n) => n !== '' && n !== '$')
  const [part, ...rest] = names
  const nodes: Node[] = []
  if (part === 'roles') nodes.push(...insideRole(definition, rest))
  else {
    let node: Node = definition
    for (const name of names) {
      node = step(node, name)
      nodes.push(node)
    }
  }
  return nodes.map(labelOf).filter((label) => label !== null)
}
