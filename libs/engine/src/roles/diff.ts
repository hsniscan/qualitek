/**
 * What every role gains and loses between two definitions (decision 0014 §12). It looks at the result, not at the patch:
 * whatever way a right reached a role, it is here. Both definitions must be valid and differ only in their roles and in
 * who is in the lists of roles, as after a role change.
 */
import type { JsonObject } from '@qualitek/definition'
import { get, keys } from '@qualitek/definition/json'
import { rightsWithout, roleVersion } from './rights.ts'
import type { Right, RoleVersion } from './rights.ts'

export type RoleScope = 'own' | 'assigned' | 'all'

export interface RoleDiff {
  readonly role: string
  readonly change: 'added' | 'removed' | 'changed'
  /** The records the role reaches, before and after; null where the role is not there. */
  readonly scope: { readonly before: RoleScope | null; readonly after: RoleScope | null }
  /** Whether it reaches records it did not: then everything it may do is new on them. */
  readonly wider: boolean
  readonly gained: readonly Right[]
  readonly lost: readonly Right[]
}

export interface RoleComparison {
  readonly before: RoleVersion
  readonly after: RoleVersion
  /** Roles that are new, gone, or give something else; sorted. A new label alone is not a difference. */
  readonly diffs: readonly RoleDiff[]
}

export const roleIds = ({ definition }: RoleVersion): readonly string[] =>
  keys(get(definition, 'roles'))

/** 'own' and 'assigned' each reach records the other does not. */
const isWider = (before: RoleScope | null, after: RoleScope | null): boolean =>
  after !== null && after !== before && before !== 'all'

function diffOf(before: RoleVersion, after: RoleVersion, role: string): RoleDiff[] {
  const was = before.rightsOf(role)
  const is = after.rightsOf(role)
  const scope = {
    before: (was.scope ?? null) as RoleScope | null,
    after: (is.scope ?? null) as RoleScope | null,
  }
  const gained = rightsWithout(is.rights, was.rights)
  const lost = rightsWithout(was.rights, is.rights)
  const change = was.role === undefined ? 'added' : is.role === undefined ? 'removed' : 'changed'
  const same = change === 'changed' && scope.before === scope.after
  if (same && gained.length === 0 && lost.length === 0) return []
  return [{ role, change, scope, wider: isWider(scope.before, scope.after), gained, lost }]
}

export function compareVersions(before: RoleVersion, after: RoleVersion): RoleComparison {
  const roles = [...new Set([...roleIds(before), ...roleIds(after)])].sort()
  return { before, after, diffs: roles.flatMap((role) => diffOf(before, after, role)) }
}

/** What taking the change back would be, before it is made: the same two definitions the other way round. */
export const undoOf = ({ before, after }: RoleComparison): RoleComparison =>
  compareVersions(after, before)

export function accessDiff(before: JsonObject, after: JsonObject): readonly RoleDiff[] {
  return compareVersions(roleVersion(before), roleVersion(after)).diffs
}
