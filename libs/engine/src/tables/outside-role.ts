/** Which roles are not of the house (decision 0031 §4). */
import { get } from '@qualitek/definition/json'
import type { JsonValue, PartyKind } from '@qualitek/definition'

const HOUSE = 'main_contractor'

/**
 * Whether a column that is added stays hidden from the role. Written the other way round, so that whatever is not surely
 * of the main contractor is outside: also a role for any party, which may be given to somebody of another company.
 */
export const isOutsideRole = (role: JsonValue | undefined): boolean =>
  get(role, 'party_scope') !== 'all' || get(role, 'party_kind') !== HOUSE

/** Whether the companies of the kind are not of the house. */
export const isOutsideKind = (kind: PartyKind): kind is Exclude<PartyKind, typeof HOUSE> =>
  kind !== HOUSE
