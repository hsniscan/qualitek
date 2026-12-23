import type { ApiError, ErrorCode } from '../api/contract.ts'
import type { RoleRejection, WrongPart } from '../api/role-refusals.ts'
import { errorText } from '../auth/FormAlert.tsx'
import type { MessageKey } from '../messages.ts'
import { dutyLines, rightLines, type EffectLine, type Wording } from './effect-text.ts'
import { ROLES_WORDING } from './labels.ts'

// Why a role change was refused, with what the server says about it (decision 0014, section 15).

export interface RefusalText {
  readonly main: string
  /** What it is about: rights, places, people. */
  readonly lines: readonly EffectLine[]
  /** The server names one reason, or the first of many rules: there may be more in the way. */
  readonly more: boolean
}

/** The server names no more broken rules than this (MAX_PROBLEMS in apps/api). */
const MOST_TOLD = 20

const REASON_KEY = {
  restricted_role: 'roles_refusal_restricted_role',
  own_role: 'roles_refusal_own_role',
  missing_rights: 'roles_refusal_missing_rights',
} as const

/** What the validator found, code by code. A place that is about who writes a field has its own words. */
const REJECTION_KEY: Readonly<Record<string, MessageKey>> = {
  role_without_permission: 'roles_rejected_needs_read',
  role_without_module: 'roles_rejected_needs_module',
  sod_no_capable_approver: 'roles_rejected_no_approver',
  required_field_not_writable: 'roles_rejected_required_field',
  action_without_read: 'roles_rejected_without_read',
  assign_not_assignable: 'roles_rejected_not_assignable',
  role_scope_undefined: 'roles_rejected_no_scope',
  key_or_party_field_hidden: 'roles_rejected_fixed_field',
  fixed_field_depends_on_hidden: 'roles_rejected_fixed_from_hidden',
  fixed_field_unresolved: 'roles_rejected_fixed_from_hidden',
  visible_field_depends_on_hidden: 'roles_rejected_seen_from_hidden',
  visible_field_unresolved: 'roles_rejected_seen_from_hidden',
}

const rejectionKey = ({ code, where }: RoleRejection): MessageKey => {
  if (code === 'role_without_permission' && where.endsWith('.editable_by')) {
    return 'roles_rejected_needs_update'
  }
  return Object.hasOwn(REJECTION_KEY, code)
    ? (REJECTION_KEY[code] ?? 'roles_rejected_other')
    : 'roles_rejected_other'
}

/** Inside a role the first name is the role's own: everybody knows which role this is about. */
const placeOf = ({ where, labels }: RoleRejection, { names, roles }: Wording): string => {
  const [part, id] = where.replace(/^\$\./, '').split('.')
  const isNamed = part === 'roles' && roles.roles.some((role) => role.id === id)
  const rest = isNamed ? labels.slice(1) : labels
  return rest.length === 0 ? '' : names.place(rest)
}

function rejectionLines(
  rejections: readonly RoleRejection[],
  wording: Wording,
): readonly EffectLine[] {
  const byText = Map.groupBy(rejections, rejectionKey)
  return [...byText].map(([key, list]) => ({
    term: wording.t(key),
    items: [...new Set(list.map((one) => placeOf(one, wording)))].filter((place) => place !== ''),
  }))
}

/** What of a request somebody can put right; for the rest only a fresh page helps. */
function wrongText({ at, rule }: WrongPart, { t, roles }: Wording): string {
  const { limits } = roles
  const isName = at.startsWith('label/')
  if (isName || at.startsWith('description/')) {
    if (rule === 'pattern') {
      return t(isName ? 'roles_wrong_name_characters' : 'roles_wrong_description_characters')
    }
    if (rule === 'maxLength') {
      return isName
        ? t('roles_name_too_long', { n: limits.label })
        : t('roles_description_too_long', { n: limits.description })
    }
    if (rule === 'unknown_language') return t('roles_wrong_language')
  }
  return t(rule === 'too_many_parts' ? 'roles_wrong_too_much' : 'error_invalid_change')
}

export type Refusal = Pick<ApiError, 'code' | 'retryAfterSeconds' | 'roleRefusal'>

/** The same code says something else when it is about the people who have the role. */
const PEOPLE_KEY: Readonly<Partial<Record<ErrorCode, MessageKey>>> = {
  forbidden: 'roles_refusal_forbidden_people',
  role_not_allowed: 'roles_refusal_invited_people',
}

function mainText(error: Refusal, wording: Wording, reverting: boolean): string {
  const { t } = wording
  const { reason, people = [], limit, rejections = [], wrongParts = [] } = error.roleRefusal ?? {}
  if (error.code === 'invalid_change' && wrongParts.length > 0) {
    return [...new Set(wrongParts.map((part) => wrongText(part, wording)))].join(' ')
  }
  if (reason !== undefined) return t(REASON_KEY[reason])
  if (limit !== undefined) return t('roles_refusal_limit', { n: limit })
  // The lines under it say which rule: the general sentence would only guess.
  if (rejections.length > 0) return t('roles_refusal_rejected')
  // Taking a change back does not ask where people go: it is done elsewhere.
  if (error.code === 'role_in_use' && reverting) return t('roles_refusal_in_use_revert')
  const aboutPeople = people.length > 0 ? PEOPLE_KEY[error.code] : undefined
  return aboutPeople === undefined ? errorText(t, error, ROLES_WORDING) : t(aboutPeople)
}

export interface Around {
  readonly reverting?: boolean
  /** Modules that were closed in the same change: the refusal does not say which one is missed. */
  readonly closedModules?: readonly string[]
}

export function refusalText(
  error: Refusal,
  wording: Wording,
  { reverting = false, closedModules = [] }: Around = {},
): RefusalText {
  const { t, names } = wording
  const { rights, places, people = [], rejections = [] } = error.roleRefusal ?? {}
  return {
    main: mainText(error, wording, reverting),
    lines: [
      ...rightLines(rights ?? [], wording),
      ...dutyLines(places ?? [], wording),
      ...rejectionLines(rejections, wording),
      ...(closedModules.length > 0 && rejections.some(({ code }) => code === 'role_without_module')
        ? [{ term: t('roles_refusal_closed_here'), items: closedModules.map(names.module) }]
        : []),
      ...(people.length === 0
        ? []
        : [{ term: t('roles_refusal_people'), items: people.map(({ name }) => name) }]),
    ],
    more: people.length > 0 || rejections.length >= MOST_TOLD,
  }
}
