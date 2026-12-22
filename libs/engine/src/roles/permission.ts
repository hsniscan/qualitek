/**
 * Who may make a role change (decision 0014 §12). The account owner makes any. A manager, who holds an admin role, does
 * not touch a role with power over the project or one he holds, and gives nothing he does not have himself.
 */
import { jsonEqual } from '@qualitek/definition'
import type { JsonValue } from '@qualitek/definition'
import { effectiveAccess } from '../access/index.ts'
import type { AccessPerson } from '../access/index.ts'
import { isRestrictedRole } from './criteria.ts'
import { roleIds } from './diff.ts'
import type { RoleComparison, RoleDiff } from './diff.ts'
import type { RoleRefusal } from './refusal.ts'
import { inShort, rightSet, rightsWithout } from './rights.ts'
import type { Right, Rights, RoleVersion } from './rights.ts'

type Escalation = Extract<RoleRefusal, { code: 'role_escalation' }>

const escalation = (
  role: string,
  reason: Escalation['reason'],
  rights: readonly Right[] = [],
): Escalation => ({ code: 'role_escalation', role, reason, rights: inShort(rights) })

/** Having them is not enough to give them: they make a role restricted. */
const isPower = (right: Right): boolean =>
  right.kind === 'manage_users' ||
  right.kind === 'ai_spend' ||
  (right.kind === 'definition' && right.level === 'edit')

/** The roles of the person that count now: a broken one, or one that needs the party he has not, gives nothing. */
function activeRoles({ compiled }: RoleVersion, person: AccessPerson): readonly string[] {
  const { ignoredRoles } = effectiveAccess(compiled, person)
  const ignored = new Set(ignoredRoles.map(({ role }) => role))
  return person.isMember ? person.roleKeys.filter((role) => !ignored.has(role)) : []
}

/**
 * What a manager can give: everything one of his roles lets him do on every record. A role that reaches only the
 * records of his party does not count, for the role he changes may be held by people of another. Null: anything.
 */
export function giveableRights(version: RoleVersion, person: AccessPerson): Rights | null {
  if (person.accountOwner) return null
  const all = activeRoles(version, person)
    .map(version.rightsOf)
    .filter(({ scope }) => scope === 'all')
    .flatMap(({ rights }) => [...rights.values()])
  return rightSet(all.filter((right) => !isPower(right)))
}

const mayManage = ({ compiled }: RoleVersion, person: AccessPerson): boolean =>
  effectiveAccess(compiled, person).manageRoles

/** Before anything is worked out: whether the person may change this role at all; undefined: a new one. */
export function refuseTarget(
  version: RoleVersion,
  person: AccessPerson,
  role: string | undefined,
): RoleRefusal | null {
  if (!mayManage(version, person)) return { code: 'forbidden' }
  if (person.accountOwner || role === undefined) return null
  if (isRestrictedRole(version.rightsOf(role).role)) return escalation(role, 'restricted_role')
  return person.roleKeys.includes(role) ? escalation(role, 'own_role') : null
}

const sameRole = (a: JsonValue | undefined, b: JsonValue | undefined): boolean =>
  a === undefined || b === undefined ? a === b : jsonEqual(a, b)

function refuseRole(
  { before, after, diffs }: RoleComparison,
  person: AccessPerson,
  role: string,
): RoleRefusal | null {
  const [was, is] = [before.rightsOf(role).role, after.rightsOf(role).role]
  const same = sameRole(was, is)
  const restricted = [was, is].some((r) => r !== undefined && isRestrictedRole(r))
  if (restricted && !same) return escalation(role, 'restricted_role')
  const own = person.roleKeys.includes(role)
  return own && (!same || diffs.some((d) => d.role === role)) ? escalation(role, 'own_role') : null
}

function refuseGain(
  { after }: RoleComparison,
  giveable: Rights,
  { role, wider, gained }: RoleDiff,
): RoleRefusal | null {
  const given = wider ? after.rightsOf(role).rights : rightSet(gained)
  const missing = rightsWithout(given, giveable)
  return missing.length > 0 ? escalation(role, 'missing_rights', missing) : null
}

/**
 * Whether the person may make the change, by its result; null: yes. It holds for taking a change back as well. Cheap:
 * asked again under the lock, with the roles the person has then (§13, step 4).
 */
export function checkRoleRights(change: RoleComparison, person: AccessPerson): RoleRefusal | null {
  if (!mayManage(change.before, person)) return { code: 'forbidden' }
  const giveable = giveableRights(change.before, person)
  if (giveable === null) return null
  const roles = [...new Set([...roleIds(change.before), ...roleIds(change.after)])].sort()
  for (const role of roles) {
    const no = refuseRole(change, person, role)
    if (no !== null) return no
  }
  for (const diff of change.diffs) {
    const no = refuseGain(change, giveable, diff)
    if (no !== null) return no
  }
  return null
}
