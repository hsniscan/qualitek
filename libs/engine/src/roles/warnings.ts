/**
 * What a screen says about a role before anybody presses anything (decision 0014 §5, §13): that it cannot open a record
 * though it may, and what keeps it from being removed.
 */
import { adminRoleKeys } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import type { JsonObject } from '@qualitek/definition'
import type { FieldsByType } from './change.ts'
import { roleIds } from './diff.ts'
import type { HeldDuty } from './refusal.ts'
import { roleVersion } from './rights.ts'
import type { RoleVersion } from './rights.ts'
import type { RolePlace } from './role-lists.ts'

/**
 * Without the role an inspection point is gone, and an empty list means something else than the list did: nobody has to
 * approve, or nobody can write. Only who is told may be nobody. Undefined: the role can leave the list.
 */
function heldBy(role: string, { kind, roles }: RolePlace): HeldDuty['reason'] | undefined {
  if (kind === 'point') return 'inspection_point'
  return kind !== 'notify' && roles.every((id) => id === role) ? 'last_role' : undefined
}

/** Of these lists the ones the role is in and cannot leave, each with the reason. */
export const heldDuties = (role: string, places: readonly RolePlace[]): readonly HeldDuty[] =>
  places.flatMap((place) => {
    const reason = place.roles.includes(role) ? heldBy(role, place) : undefined
    return reason === undefined ? [] : [{ kind: place.kind, at: place.at, reason }]
  })

/**
 * Record types the role may open records of but cannot: a field that must have a value is not one it writes. What a
 * role that opens only its own records writes as the owner, the engine fills in.
 */
export function cannotOpen(
  { compiled, model, definition }: RoleVersion,
  role: string,
): FieldsByType {
  const own = get(get(get(definition, 'roles'), role), 'party_scope') === 'own'
  const types = [...(compiled.roles.get(role)?.records ?? [])].flatMap(([type, record]) => {
    const { actions, hasModule, writable } = record
    if (!hasModule || !actions.has('read') || !actions.has('create')) return []
    const fields = model().recordTypes.get(type)
    const required = fields?.required ?? []
    // a part of a link or a table is asked for only when a row is made: always, when there must be one
    const asked = (container: string | undefined): boolean =>
      container === undefined ||
      (writable.has(container) && required.some(({ path }) => path === container))
    const missing = required
      .filter(({ path, container }) => asked(container) && !writable.has(path))
      .map(({ path }) => path)
      .filter((path) => !(own && path === fields?.partyField))
    return missing.length > 0 ? [[type, missing] as const] : []
  })
  return Object.fromEntries(types)
}

export interface RoleWarnings {
  /** Record type -> the fields that keep the role from opening a record. */
  readonly cannot_open: FieldsByType
  /** Lists the role cannot leave: it is not removed, and does not go out of one of them. */
  readonly held: readonly HeldDuty[]
  /**
   * The only role that manages the others: it is not removed and keeps that power, whatever lists it is in. Named like
   * the refusal.
   */
  readonly no_admin_role: boolean
}

/** For every role of the definition. */
export function roleWarnings(definition: JsonObject): Readonly<Record<string, RoleWarnings>> {
  const version = roleVersion(definition)
  const [admin, ...others] = adminRoleKeys(definition)
  return Object.fromEntries(
    roleIds(version).map((role) => [
      role,
      {
        cannot_open: cannotOpen(version, role),
        held: heldDuties(role, version.places),
        no_admin_role: role === admin && others.length === 0,
      },
    ]),
  )
}
