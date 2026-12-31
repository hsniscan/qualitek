/**
 * Every place in a definition, outside `roles`, where roles are listed (decision 0014 §12, §13). A test finds the same
 * places in the schema: a new list of roles there fails it until it stands here.
 */
import type { JsonObject, JsonValue, Place } from '@qualitek/definition'
import { get, isArray, isObject, keys, strings } from '@qualitek/definition/json'

/**
 *   edit      may write the field
 *   replace   changes the value of the field once there is one
 *   person    can be chosen in the person field
 *   submit    submits the step, or moves a record into the state
 *   approve, revoke
 *   move      makes one transition of a status chain
 *   point     has an inspection point: the roles are the keys of an object
 *   import    approves an import
 *   notify    is told; the only list that may end up empty
 */
export type RoleListKind =
  | 'edit'
  | 'replace'
  | 'person'
  | 'submit'
  | 'approve'
  | 'revoke'
  | 'move'
  | 'point'
  | 'import'
  | 'notify'

/** A path in which '*' stands for every key of an object and every element of an array. */
export interface RoleList {
  readonly at: string
  readonly kind: RoleListKind
}

/** A field, a field of a group, and the parts of either. */
const FIELDS = ['record_types/*/fields/*', 'record_types/*/field_groups/*/fields/*'].flatMap(
  (field) => [field, `${field}/through/*`, `${field}/columns/*`],
)

export const ROLE_LISTS: readonly RoleList[] = [
  ...FIELDS.map((field) => ({ at: `${field}/editable_by`, kind: 'edit' as const })),
  ...FIELDS.map((field) => ({ at: `${field}/replace_by`, kind: 'replace' as const })),
  ...FIELDS.map((field) => ({ at: `${field}/roles`, kind: 'person' as const })),
  { at: 'workflows/*/submit_roles', kind: 'submit' },
  { at: 'workflows/*/steps/*/submit_roles', kind: 'submit' },
  { at: 'workflows/*/states/*/submit_roles', kind: 'submit' },
  { at: 'workflows/*/steps/*/approve_roles', kind: 'approve' },
  { at: 'workflows/*/states/*/approve_roles', kind: 'approve' },
  { at: 'workflows/*/revoke_roles', kind: 'revoke' },
  { at: 'workflows/*/transitions/*/roles', kind: 'move' },
  { at: 'workflows/*/steps/*/points', kind: 'point' },
  { at: 'workflows/inspection_plans/*/steps/*/points', kind: 'point' },
  { at: 'imports/*/approval_roles', kind: 'import' },
  { at: 'project/lists/*/roles', kind: 'notify' },
  { at: 'rules/*/do/*/notify/to', kind: 'notify' },
  { at: 'metrics/*/target/notify', kind: 'notify' },
  { at: 'schedules/*/do/send/to', kind: 'notify' },
  { at: 'schedules/*/do/notify/to', kind: 'notify' },
]

/** One list of roles that is there. */
export interface RolePlace {
  readonly kind: RoleListKind
  /** Its address; an element of an array by its id, or by its index when it has none. */
  readonly at: string
  readonly place: Place
  readonly roles: readonly string[]
}

type Found = Pick<RolePlace, 'at' | 'place'> & { readonly value: JsonValue }

function children({ at, place, value }: Found): Found[] {
  if (isArray(value))
    return value.map((item, i) => {
      const id = get(item, 'id')
      const name = typeof id === 'string' ? id : String(i)
      return { at: `${at}/${name}`, place: [...place, i], value: item }
    })
  return keys(value).flatMap((key) => child({ at, place, value }, key))
}

function child({ at, place, value }: Found, key: string): Found[] {
  const inner = isObject(value) ? get(value, key) : undefined
  return inner === undefined ? [] : [{ at: `${at}/${key}`, place: [...place, key], value: inner }]
}

function placesOf(definition: JsonObject, { at, kind }: RoleList): RolePlace[] {
  let found: Found[] = [{ at: '', place: [], value: definition }]
  for (const part of at.split('/'))
    found = found.flatMap((node) => (part === '*' ? children(node) : child(node, part)))
  // recipients can also be one word, such as 'approvers'
  return found.flatMap(({ value, ...where }) =>
    isArray(value) || kind === 'point'
      ? [{ kind, ...where, roles: isArray(value) ? strings(value) : keys(value) }]
      : [],
  )
}

/** Every list of roles in the definition, empty ones too. */
export function rolePlaces(definition: JsonObject): readonly RolePlace[] {
  return ROLE_LISTS.flatMap((list) => placesOf(definition, list))
}

/** Of the list of a field: its record type and its path as in a role's field list. */
export function fieldOfPlace({ place }: RolePlace): { type: string; path: string } {
  // record_types/<type>/fields/<field>[/through/<part>]/... or .../field_groups/<group>/fields/<field>/...
  const names = place.filter((_, i) => i % 2 === 1).slice(0, 3)
  const [type = '', field = '', part] = names.map(String)
  return { type, path: part === undefined ? field : `${field}.${part}` }
}
