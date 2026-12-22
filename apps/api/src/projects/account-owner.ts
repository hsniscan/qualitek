import type { AccountRole } from '@qualitek/db/query'

/**
 * The one rule for what only the owner of the company account may do: create a project, install
 * packages, undo an installation (decision 0012 §6). It stays the rule for the last two with the
 * permissions of the definition as well (decision 0014 §14): before an installation there is no
 * role to read one from. The database functions apply the same rule themselves.
 */
export const isAccountOwner = (role: AccountRole | null): boolean => role === 'owner'
