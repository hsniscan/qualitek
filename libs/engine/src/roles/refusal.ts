/** Why a role change is refused (decision 0014 §13, §15). The codes are those of the answer. */
import type { Right } from './rights.ts'
import type { RoleListKind } from './role-lists.ts'

export interface RoleDuty {
  readonly kind: RoleListKind
  /** The address of the list in the definition. */
  readonly at: string
}

/** `last_role`: nobody else is in the list. */
export interface HeldDuty extends RoleDuty {
  readonly reason: 'last_role' | 'inspection_point'
}

export type RoleRefusal =
  /** The request is not a role change. */
  | {
      readonly code: 'invalid_change'
      readonly problems: readonly { readonly at: string; readonly rule: string }[]
    }
  /** It names a role that is not there. */
  | { readonly code: 'role_unknown'; readonly role: string }
  /** The person does not manage roles. */
  | { readonly code: 'forbidden' }
  /** Not for a manager: the role itself, or the rights listed. */
  | {
      readonly code: 'role_escalation'
      readonly role: string
      readonly reason: 'restricted_role' | 'own_role' | 'missing_rights'
      readonly rights: readonly Right[]
    }
  /** The members may not be moved to this role by a manager. */
  | { readonly code: 'role_not_allowed'; readonly role: string }
  | { readonly code: 'role_name_taken'; readonly role: string }
  | { readonly code: 'role_limit_reached'; readonly limit: number }
  /** The role is the last one in these lists, or has these inspection points. */
  | { readonly code: 'role_has_duty'; readonly role: string; readonly places: readonly HeldDuty[] }
  | { readonly code: 'no_admin_role' }
  /**
   * The definition would not be valid. Code and place alone, down to the field: the message of the validator names what
   * is in it.
   */
  | {
      readonly code: 'role_rejected'
      readonly problems: readonly { readonly code: string; readonly where: string }[]
    }

export type RoleRefusalCode = RoleRefusal['code']

export type Refused = { readonly ok: false } & RoleRefusal

export const refused = (refusal: RoleRefusal): Refused => ({ ok: false, ...refusal })
