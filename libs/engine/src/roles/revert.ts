/**
 * Taking a role change back (decision 0014 §13): the definition as it was becomes the next one. It is asked everything a
 * change is asked, so nobody gives himself by taking back what he could not give. Whether it is the last change, and what
 * happens to its members, the caller asks the database.
 */
import { jsonEqual, setIn } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import type { AccessPerson } from '../access/index.ts'
import { finish } from './finish.ts'
import type { RolePlan } from './finish.ts'
import { changedRoles } from './meaning.ts'
import { refuseTarget } from './permission.ts'
import { refused } from './refusal.ts'
import type { Refused } from './refusal.ts'
import { roleVersion } from './rights.ts'
import type { RoleVersion } from './rights.ts'

/** The definition without its roles and with nobody in the lists of roles; the inspection points stay. */
const bare = ({ definition, places }: RoleVersion): JsonObject =>
  places
    .filter(({ kind }) => kind !== 'point')
    .reduce((d, { place }) => setIn(d, place, []), setIn(definition, ['roles'], {}))

/** The one role that differs, or null when none does. */
function changedRole(before: RoleVersion, after: RoleVersion): string | null {
  const [role = null, ...others] = changedRoles(before.definition, after.definition)
  if (others.length > 0 || !jsonEqual(bare(before), bare(after)))
    throw new RangeError('the two definitions differ in something else than one role')
  return role
}

/**
 * `current`: the definition that is valid now; `previous`: the one its last role change was made from. RangeError when
 * more lies between them than the change of one role: then one of the two is not what it was taken for.
 */
export function planRoleRevert(
  current: JsonObject,
  previous: JsonObject,
  person: AccessPerson,
): RolePlan | Refused {
  const before = roleVersion(current)
  const barred = refuseTarget(before, person, undefined)
  if (barred !== null) return refused(barred)
  const role = changedRole(before, roleVersion(previous))
  return finish(before, { ok: true, definition: previous }, person, role)
}
