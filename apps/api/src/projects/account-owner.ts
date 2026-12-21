import type { AccountRole } from '@qualitek/db/query'

/**
 * The one rule for what only the owner of the company account may do: create a project, install
 * packages, undo an installation (decision 0012 §6). İş 4 puts the definition's own permission in
 * its place for the last two. The database functions apply the same rule themselves.
 */
export const isAccountOwner = (role: AccountRole | null): boolean => role === 'owner'
