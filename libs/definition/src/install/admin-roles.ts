/**
 * The admin-role criterion of decision 0012 §6 and 0014 §12: who holds such a role may change roles, and the person who
 * installs the packages receives them. A role qualifies by its fields alone (definition "edit", manage_users true,
 * party_scope "all"), never by its id (rule 1). The database function app_project_install_roles applies the same
 * criterion; the two must change together (Job 4). Tested with tools/fixtures/role_power.json.
 */
import { entries, get } from '../json/value.ts'
import type { Maybe } from '../json/value.ts'

export function isAdminRole(role: Maybe): boolean {
  return (
    get(role, 'definition') === 'edit' &&
    get(role, 'manage_users') === true &&
    get(role, 'party_scope') === 'all'
  )
}

/**
 * Ids of the definition's admin roles, sorted by UTF-16 code unit (the default sort; role ids are ASCII, so this
 * equals SQL `collate "C"`). Empty when there is none.
 */
export function adminRoleKeys(definition: Maybe): string[] {
  return entries(get(definition, 'roles'))
    .filter(([, role]) => isAdminRole(role))
    .map(([key]) => key)
    .sort()
}
