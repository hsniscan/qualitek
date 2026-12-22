/** Questions about a role as it is written in the definition (decision 0014 §2). */
import { entries, get, has, isArray, isObject, isString } from '@qualitek/definition/json'
import type { JsonValue } from '@qualitek/definition'
import { RECORD_ACTIONS } from './types.ts'

type Maybe = JsonValue | undefined

const NARROW_SCOPES = ['own', 'assigned']
const DEFINITION_LEVELS = ['none', 'view', 'edit']
const FIELD_LISTS = ['hidden_fields', 'readonly_fields', 'visible_fields']
/** party_kind values whose roles work without a party. */
const PARTYLESS_KINDS = ['any', 'main_contractor']

/**
 * Whether the role gives nothing to a person without a party: it is meant for another side than the main contractor,
 * or it does not see all parties. A missing party_kind means "any"; an unknown value needs a party. The same question
 * as the database function app_role_needs_party; both are tested with tools/fixtures/role_needs_party.json.
 */
export function roleNeedsParty(role: Maybe): boolean {
  const kind = get(role, 'party_kind')
  const partyless = kind === undefined || (isString(kind) && PARTYLESS_KINDS.includes(kind))
  return !partyless || get(role, 'party_scope') !== 'all'
}

const isTextList = (v: Maybe): boolean => isArray(v) && v.every(isString)
const isOneOf = (v: Maybe, allowed: readonly string[]): boolean =>
  isString(v) && allowed.includes(v)

function areActions(v: Maybe): boolean {
  return isArray(v) && v.every((a) => isOneOf(a, RECORD_ACTIONS))
}

/**
 * Why the role is broken, or undefined. The schema keeps such a role out of a definition; one that got in all the same
 * gives nothing, instead of the part of it that can still be read. An unknown party_kind is not broken: it needs a
 * party, as in the database.
 */
export function roleProblem(role: Maybe): string | undefined {
  if (!isObject(role)) return 'not an object'
  if (!isOneOf(get(role, 'party_scope'), ['all', ...NARROW_SCOPES])) return 'party_scope'
  if (!isTextList(get(role, 'modules'))) return 'modules'
  const records = get(role, 'records')
  if (!isObject(records) || !entries(records).every(([, a]) => areActions(a))) return 'records'
  if (!isOneOf(get(role, 'definition'), DEFINITION_LEVELS)) return 'definition'
  if (typeof get(role, 'ai_spend') !== 'boolean') return 'ai_spend'
  if (has(role, 'manage_users') && typeof get(role, 'manage_users') !== 'boolean')
    return 'manage_users'
  return FIELD_LISTS.find((name) => {
    const lists = get(role, name)
    if (lists === undefined) return false
    return !isObject(lists) || !entries(lists).every(([, paths]) => isTextList(paths))
  })
}
