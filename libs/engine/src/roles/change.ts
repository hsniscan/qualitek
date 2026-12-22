/**
 * What a request asks for (decision 0014 §13): an intent, not a patch. It is checked with a JSON Schema that takes the
 * parts of a role from the schema of the definition, so the two cannot drift apart. It carries no id for a new role: the
 * server makes that, and the intent is what a repeated request is compared by.
 */
import { schemaProblems } from '@qualitek/definition'
import type { Id, JsonObject, JsonValue, Label, Role } from '@qualitek/definition'
import { get, isObject } from '@qualitek/definition/json'
import { excessOf } from './bounds.ts'
import type { Refused } from './refusal.ts'
import { refused } from './refusal.ts'

/** Everything a role gives; what it is called, whose it is and which party it is for are not part of it. */
export type RoleGrants = Omit<Role, 'label' | 'description' | 'package' | 'party_kind'>
/** Record type -> fields, written as in the field lists of a role. */
export type FieldsByType = Readonly<Record<string, readonly string[]>>

interface Named {
  readonly label: Label
  /** Empty in every language: none. */
  readonly description?: Label
}

export interface CreateRole extends Named {
  readonly kind: 'create'
  /** For good: it is not changed afterwards. */
  readonly party_kind: NonNullable<Role['party_kind']>
  readonly grants: RoleGrants
  /** Fields only listed roles may write, in whose list the new role goes. */
  readonly editable_fields?: FieldsByType
  /** Fields that would start hidden and shall not (startingHidden). */
  readonly open_fields?: FieldsByType
}
export interface CopyRole extends Named {
  readonly kind: 'copy'
  readonly from: Id
}
export interface RenameRole extends Named {
  readonly kind: 'rename'
  readonly role: Id
}
export interface ChangeGrants {
  readonly kind: 'grants'
  readonly role: Id
  /** All of them, as they shall be: what is left out goes. */
  readonly grants: RoleGrants
  /** All fields in whose list the role shall be; left out: as they are. */
  readonly editable_fields?: FieldsByType
}
export interface RemoveRole {
  readonly kind: 'remove'
  readonly role: Id
  /** The role its active members get; the database says whether one is needed. */
  readonly move_to?: Id
}
export type RoleChange = CreateRole | CopyRole | RenameRole | ChangeGrants | RemoveRole

export const MAX_LABEL = 80
export const MAX_DESCRIPTION = 300

const ref = (path: string): JsonObject => ({ $ref: `definition.schema.json#/$defs/${path}` })
const closed = (properties: JsonObject, optional: readonly string[] = []): JsonObject => ({
  type: 'object',
  properties,
  required: Object.keys(properties).filter((key) => !optional.includes(key)),
  additionalProperties: false,
})
/** Something to read, and no character that cannot be seen: with one two names would look the same. */
const READABLE = '^(?![\\s\\S]*\\p{C})[\\s\\S]*\\S'
const text = (maxLength: number): JsonObject => ({
  ...ref('label'),
  additionalProperties: { type: 'string', maxLength, pattern: READABLE },
})

const GRANT_KEYS: readonly (keyof RoleGrants)[] = [
  'party_scope',
  'modules',
  'records',
  'hidden_fields',
  'readonly_fields',
  'visible_fields',
  'definition',
  'ai_spend',
  'manage_users',
]
const OPTIONAL_GRANTS = ['hidden_fields', 'readonly_fields', 'visible_fields', 'manage_users']
const grants = closed(
  Object.fromEntries(GRANT_KEYS.map((key) => [key, ref(`role/properties/${key}`)])),
  OPTIONAL_GRANTS,
)
const fields = ref('role/properties/hidden_fields')
/** Nothing in any language stands for no description. */
const BLANK: JsonObject = {
  type: 'object',
  propertyNames: { pattern: '^[a-z]{2}$' },
  minProperties: 1,
  additionalProperties: { type: 'string', maxLength: 0 },
}
const named = {
  label: text(MAX_LABEL),
  description: { anyOf: [text(MAX_DESCRIPTION), BLANK] },
}
const id = ref('id')

const SHAPES: Readonly<Record<RoleChange['kind'], JsonObject>> = {
  create: closed(
    {
      kind: true,
      ...named,
      party_kind: ref('role/properties/party_kind'),
      grants,
      editable_fields: fields,
      open_fields: fields,
    },
    ['description', 'editable_fields', 'open_fields'],
  ),
  copy: closed({ kind: true, from: id, ...named }, ['description']),
  rename: closed({ kind: true, role: id, ...named }, ['description']),
  grants: closed({ kind: true, role: id, grants, editable_fields: fields }, ['editable_fields']),
  remove: closed({ kind: true, role: id, move_to: id }, ['move_to']),
}

export { GRANT_KEYS }

const invalid = (at: string, rule: string): Refused =>
  refused({ code: 'invalid_change', problems: [{ at, rule }] })

const isKind = (kind: JsonValue | undefined): kind is RoleChange['kind'] =>
  typeof kind === 'string' && Object.hasOwn(SHAPES, kind)

/** The change in a request body, or which part of it is wrong. */
export function parseRoleChange(
  input: JsonValue,
): { readonly ok: true; readonly change: RoleChange } | Refused {
  const excess = excessOf(input)
  if (excess !== null) return invalid('$', excess)
  const kind = get(input, 'kind')
  if (!isObject(input)) return invalid('$', 'type')
  if (!isKind(kind)) return invalid('kind', 'enum')
  const schema = { $id: 'https://qualitek.example/schema/role-change.json', ...SHAPES[kind] }
  const problems = schemaProblems(schema, input)
  if (problems.length > 0)
    return refused({
      code: 'invalid_change',
      problems: problems.map(({ loc, keyword }) => ({ at: loc, rule: keyword })),
    })
  return { ok: true, change: input as unknown as RoleChange }
}
