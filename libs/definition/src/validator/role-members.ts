/**
 * Role member counts ({role id: non-negative integer}) for the exact separation-of-duty check. Shared by the
 * `--role-members` file reader and validateDefinition, so a count Python would refuse (`type(n) is int` and
 * `n >= 0`: no fraction, no NaN or infinity, no integral float such as `1.0` as written in a file, no boolean)
 * is never used.
 */
import { definitionError } from '../errors.ts'
import type { DefinitionError } from '../errors.ts'
import { isIntegralFloat } from '../json/float-marks.ts'
import type { JsonObject } from '../json/value.ts'

export const ROLE_MEMBERS_MESSAGE =
  'role members must be an object of role id -> non-negative integer'

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** The first role whose count is not a non-negative integer, '' when `v` is not an object, else undefined. */
export function badRoleMember(v: unknown): string | undefined {
  if (!isPlainObject(v)) return ''
  return Object.keys(v).find((k) => {
    const n = v[k]
    return (
      typeof n !== 'number' || !Number.isInteger(n) || n < 0 || isIntegralFloat(v as JsonObject, k)
    )
  })
}

/** The load error for role members given to validateDefinition, or undefined when they are usable. */
export function roleMembersOptionError(v: unknown): DefinitionError | undefined {
  const bad = badRoleMember(v)
  if (bad === undefined) return undefined
  const where = bad === '' ? 'roleMembers' : `roleMembers.${bad}`
  return definitionError('load', 'load.role_members', where, ROLE_MEMBERS_MESSAGE)
}
