/** A definition as a role change made it, asked everything that holds whichever way it came about (§12, §13). */
import { adminRoleKeys, applyPatch, definitionPatch } from '@qualitek/definition'
import type { DefinitionError, DefinitionPatch, JsonObject } from '@qualitek/definition'
import type { AccessPerson } from '../access/index.ts'
import type { FieldsByType } from './change.ts'
import { compareVersions } from './diff.ts'
import type { RoleComparison } from './diff.ts'
import { roleEffect } from './effect.ts'
import type { RoleEffect } from './effect.ts'
import { changedRoles } from './meaning.ts'
import { checkRoleRights } from './permission.ts'
import { refused } from './refusal.ts'
import type { Refused } from './refusal.ts'
import { roleVersion } from './rights.ts'
import type { Right, RoleVersion } from './rights.ts'

/** The database keeps no order of keys; heeding it would write all roles anew to bring one back. */
const ANY = { order: 'any' } as const

export interface RolePlan {
  readonly ok: true
  /** The role that is made or changed; null when a change is taken back that changed nothing. */
  readonly role: string | null
  /** Without operations when the change says what is already so. */
  readonly patch: DefinitionPatch
  /** `applyPatch(definition, inverse)` gives the definition as it was, but for the order of keys. */
  readonly inverse: DefinitionPatch
  readonly definition: JsonObject
  readonly effect: RoleEffect
  /** For checkRoleRights under the lock. */
  readonly comparison: RoleComparison
}

/** What the change makes of the definition, and what of it is not in the comparison. */
export interface Draft {
  readonly ok: true
  readonly definition: JsonObject
  readonly dropped?: readonly Right[]
  readonly starts_hidden?: FieldsByType
}

/** With the field, where the place alone says only in which list of the role it is. */
const problemOf = ({ code, where, params }: DefinitionError): { code: string; where: string } => ({
  code,
  where: typeof params?.['field'] === 'string' ? `${where}.${params['field']}` : where,
})

/** `role` null: nothing says anything else than before. */
export function finish(
  before: RoleVersion,
  { definition, ...more }: Draft,
  person: AccessPerson,
  role: string | null,
): RolePlan | Refused {
  if (adminRoleKeys(definition).length === 0) return refused({ code: 'no_admin_role' })
  const changes = changedRoles(before.definition, definition).length > 0
  const patch = definitionPatch(before.definition, changes ? definition : before.definition, ANY)
  const applied = applyPatch(before.definition, patch)
  if (!applied.ok) {
    const problems = applied.errors.filter(({ kind }) => kind !== 'info').map(problemOf)
    return refused({ code: 'role_rejected', problems })
  }
  const comparison = compareVersions(before, roleVersion(applied.definition))
  const no = checkRoleRights(comparison, person)
  if (no !== null) return refused(no)
  return {
    ok: true,
    role,
    patch,
    inverse: definitionPatch(applied.definition, before.definition, ANY),
    definition: applied.definition,
    effect: roleEffect(comparison, role, more),
    comparison,
  }
}
