/** From an intent to the definition as it shall be (decision 0014 §13); copying a role has its own file. */
import { accessModel, setIn } from '@qualitek/definition'
import type { JsonObject, JsonValue, Label } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import { GRANT_KEYS } from './change.ts'
import type { ChangeGrants, CreateRole, FieldsByType, RenameRole } from './change.ts'
import { settle } from './meaning.ts'
import { refused } from './refusal.ts'
import type { HeldDuty, Refused, RoleDuty } from './refusal.ts'
import { fieldOfPlace, rolePlaces } from './role-lists.ts'
import type { RolePlace } from './role-lists.ts'
import { startingHidden } from './starting-hidden.ts'
import { heldDuties } from './warnings.ts'

export type Edited =
  | {
      readonly ok: true
      readonly definition: JsonObject
      /** Of a role made from nothing: the fields hidden without being asked for. */
      readonly starts_hidden?: FieldsByType
    }
  | Refused

const edited = (definition: JsonObject): Edited => ({ ok: true, definition })

export const dutyOf = ({ kind, at }: RolePlace): RoleDuty => ({ kind, at })

export const setRole = (
  definition: JsonObject,
  id: string,
  role: JsonObject | undefined,
): JsonObject => setIn(definition, ['roles', id], role)

export const addToList = (
  definition: JsonObject,
  { place, roles }: RolePlace,
  role: string,
): JsonObject => setIn(definition, place, [...roles, role])

const takeFromList = (
  definition: JsonObject,
  { place, roles }: RolePlace,
  role: string,
): JsonObject =>
  setIn(
    definition,
    place,
    roles.filter((id) => id !== role),
  )

const hasDuty = (role: string, places: readonly HeldDuty[]): Refused =>
  refused({ code: 'role_has_duty', role, places })

export function removeRole(definition: JsonObject, role: string): Edited {
  const places = rolePlaces(definition).filter(({ roles }) => roles.includes(role))
  const held = heldDuties(role, places)
  if (held.length > 0) return hasDuty(role, held)
  const left = places.reduce((d, place) => takeFromList(d, place, role), definition)
  return edited(setRole(left, role, undefined))
}

const pairs = (fields: FieldsByType): string[] =>
  Object.entries(fields).flatMap(([type, paths]) => paths.map((path) => `${type} ${path}`))

const invalid = (at: string, rule: string, wrong: readonly string[]): Refused =>
  refused({
    code: 'invalid_change',
    problems: wrong.map((pair) => ({ at: `${at}/${pair.replace(' ', '/')}`, rule })),
  })

/** The role in the list of exactly these fields; undefined: every list as it is. */
function setEditable(
  definition: JsonObject,
  role: string,
  fields: FieldsByType | undefined,
): Edited {
  if (fields === undefined) return edited(definition)
  const wanted = new Set(pairs(fields))
  const places = rolePlaces(definition)
    .filter(({ kind }) => kind === 'edit')
    .map((place) => {
      const { type, path } = fieldOfPlace(place)
      return { place, pair: `${type} ${path}` }
    })
  // a field without a list is written by everybody: a list with this role alone would take it from the others
  const open = [...wanted].filter((pair) => !places.some((p) => p.pair === pair))
  if (open.length > 0) return invalid('editable_fields', 'no_list', open)
  const differs = places.filter(
    ({ place, pair }) => place.roles.includes(role) !== wanted.has(pair),
  )
  const [into, out] = [true, false].map((want) =>
    differs.flatMap(({ place, pair }) => (wanted.has(pair) === want ? [place] : [])),
  ) as [RolePlace[], RolePlace[]]
  const held = heldDuties(role, out)
  if (held.length > 0) return hasDuty(role, held)
  const added = into.reduce((d, place) => addToList(d, place, role), definition)
  return edited(out.reduce((d, place) => takeFromList(d, place, role), added))
}

/** The role with these grants; what is not among them is taken out. */
function withGrants(role: JsonObject, grants: ChangeGrants['grants']): JsonObject {
  const given = grants as unknown as JsonObject
  return GRANT_KEYS.reduce((r, key) => setIn(r, [key], get(given, key)), role)
}

export function changeGrants(definition: JsonObject, change: ChangeGrants): Edited {
  const role = get(get(definition, 'roles'), change.role) as JsonObject
  const next = setRole(definition, change.role, settle(role, withGrants(role, change.grants)))
  return setEditable(next, change.role, change.editable_fields)
}

/** A description with nothing in it is none. */
export const written = (description: Label | undefined): Label | undefined =>
  Object.values(description ?? {}).some((text) => text.trim() !== '') ? description : undefined

/** Left out, the description stays; with nothing in it, it goes. */
export function renameRole(definition: JsonObject, change: RenameRole): Edited {
  const role = get(get(definition, 'roles'), change.role) as JsonObject
  const named = setIn(role, ['label'], change.label)
  const next =
    change.description === undefined
      ? named
      : setIn(named, ['description'], written(change.description))
  return edited(setRole(definition, change.role, settle(role, next)))
}

/** Both lists; a field in either stays hidden. */
function joined(a: FieldsByType, b: FieldsByType): JsonObject {
  const types = [...new Set([...Object.keys(a), ...Object.keys(b)])]
  const of = (lists: FieldsByType, type: string): readonly string[] =>
    Object.hasOwn(lists, type) ? (lists[type] ?? []) : []
  return Object.fromEntries(types.map((t) => [t, [...new Set([...of(a, t), ...of(b, t)])]]))
}

/** The new role belongs to no package. */
export function createRole(definition: JsonObject, id: string, change: CreateRole): Edited {
  const { label, party_kind, grants, open_fields = {} } = change
  const description = written(change.description)
  const model = accessModel(definition)
  const unknown = pairs(open_fields).filter((pair) => {
    const [type = '', path = ''] = pair.split(' ')
    return !model.knows(type, path)
  })
  if (unknown.length > 0) return invalid('open_fields', 'unknown_field', unknown)
  const starts_hidden = startingHidden(definition, open_fields, grants.visible_fields)
  const hidden = joined(grants.hidden_fields ?? {}, starts_hidden)
  const named: JsonObject = {
    label,
    ...(description === undefined ? {} : { description }),
    party_kind,
  }
  const role = withGrants(named, grants)
  const all: JsonValue | undefined = Object.keys(hidden).length > 0 ? hidden : undefined
  const next = setRole(definition, id, setIn(role, ['hidden_fields'], all))
  const made = setEditable(next, id, change.editable_fields)
  return made.ok ? { ...made, starts_hidden } : made
}
