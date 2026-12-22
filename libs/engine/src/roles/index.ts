/**
 * Role changes (decision 0014 §12, §13): from what a person asks for to the patch, the patch back, what it gives and
 * takes, and why it is refused. Pure, like the access layer it stands on: members, invitations, locks and versions are
 * the business of the caller.
 */
export { MAX_CHANGE_DEPTH, MAX_CHANGE_KEY, MAX_CHANGE_KEYS, MAX_CHANGE_PARTS } from './bounds.ts'
export { GRANT_KEYS, MAX_DESCRIPTION, MAX_LABEL, parseRoleChange } from './change.ts'
export type {
  ChangeGrants,
  CopyRole,
  CreateRole,
  FieldsByType,
  RemoveRole,
  RenameRole,
  RoleChange,
  RoleGrants,
} from './change.ts'
export { isRestrictedRole } from './criteria.ts'
export { accessDiff, undoOf } from './diff.ts'
export type { RoleComparison, RoleDiff, RoleScope } from './diff.ts'
export type { RoleEffect } from './effect.ts'
export type { RolePlan } from './finish.ts'
export { roleOverview } from './overview.ts'
export type { RoleOverview } from './overview.ts'
export { checkRoleRights } from './permission.ts'
export { MAX_ROLES, planRoleChange } from './plan.ts'
export type { HeldDuty, Refused, RoleDuty, RoleRefusal, RoleRefusalCode } from './refusal.ts'
export { planRoleRevert } from './revert.ts'
export type { FieldAction, Right } from './rights.ts'
export { ROLE_LISTS, rolePlaces } from './role-lists.ts'
export type { RoleList, RoleListKind, RolePlace } from './role-lists.ts'
export { startingHidden } from './starting-hidden.ts'
export { roleWarnings } from './warnings.ts'
export type { RoleWarnings } from './warnings.ts'
