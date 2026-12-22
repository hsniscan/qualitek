// The person of a request, as the rules of a role change ask for them (decision 0014 §12).
import type { ProjectScope } from '@qualitek/db/query'
import type { AccessPerson } from '@qualitek/engine'
import { isAccountOwner } from '../account-owner.ts'

/** The person as the scope found them; asked again under the lock. */
export const personOf = (scope: ProjectScope): AccessPerson => ({
  accountOwner: isAccountOwner(scope.accountRole),
  isMember: scope.isMember,
  roleKeys: scope.roleKeys,
  partyId: scope.partyId,
  people: null,
})
