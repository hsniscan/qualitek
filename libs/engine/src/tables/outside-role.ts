/** Which roles are not of the house (decision 0031 §4). */
import { get } from '@qualitek/definition/json'
import type { JsonValue } from '@qualitek/definition'

/**
 * Whether a column that is added stays hidden from the role. Written the other way round, so that whatever is not surely
 * of the main contractor is outside: also a role for any party, which may be given to somebody of another company.
 */
export const isOutsideRole = (role: JsonValue | undefined): boolean =>
  get(role, 'party_scope') !== 'all' || get(role, 'party_kind') !== 'main_contractor'
