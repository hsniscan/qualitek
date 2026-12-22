/** Which roles give power over the project itself (decision 0014 §12). */
import { get } from '@qualitek/definition/json'
import type { JsonValue } from '@qualitek/definition'

type Maybe = JsonValue | undefined

const HARMLESS_LEVELS: readonly Maybe[] = ['none', 'view']

/**
 * Whether only the account owner touches or gives the role: it may edit the definition, spend on AI or manage users.
 * Written the other way round, so that an unexpected value counts as power; only a missing manage_users means no.
 * Every admin role (isAdminRole) is one of these. The same question as the database function app_role_is_restricted;
 * both are tested with tools/fixtures/role_power.json.
 */
export function isRestrictedRole(role: Maybe): boolean {
  const manages = get(role, 'manage_users')
  return (
    !HARMLESS_LEVELS.includes(get(role, 'definition')) ||
    get(role, 'ai_spend') !== false ||
    (manages !== undefined && manages !== false)
  )
}
