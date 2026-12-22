/**
 * The whole answer to a role change, before anything is written (decision 0014 §13, steps 2 and 3): the patch, the
 * patch that takes it back, the new definition and what it does, or why it is refused. Pure. Who is a member, who is
 * invited and what is true under the lock is asked by the caller; checkRoleRights answers it again there.
 */
import type { JsonObject } from '@qualitek/definition'
import { get, keys, strings } from '@qualitek/definition/json'
import type { AccessPerson } from '../access/index.ts'
import type { CopyRole, CreateRole, RoleChange } from './change.ts'
import { copyRole } from './copy.ts'
import { isRestrictedRole } from './criteria.ts'
import { roleIds } from './diff.ts'
import { changeGrants, createRole, dutyOf, removeRole, renameRole } from './edit.ts'
import type { RoleEffect } from './effect.ts'
import { finish } from './finish.ts'
import type { Draft, RolePlan } from './finish.ts'
import { roleNamed } from './names.ts'
import { refuseTarget } from './permission.ts'
import { refused } from './refusal.ts'
import type { Refused, RoleRefusal } from './refusal.ts'
import { roleVersion } from './rights.ts'
import type { RoleVersion } from './rights.ts'

export const MAX_ROLES = 50
const NEW_ID = /^[a-z][a-z0-9_]{0,63}$/u

function refuseNew(before: RoleVersion, { label }: CreateRole | CopyRole): RoleRefusal | null {
  if (roleIds(before).length >= MAX_ROLES) return { code: 'role_limit_reached', limit: MAX_ROLES }
  const taken = roleNamed(before.definition, label)
  return taken === undefined ? null : { code: 'role_name_taken', role: taken }
}

/** The role the members would move to. */
function refuseMove(
  before: RoleVersion,
  { role, move_to }: Extract<RoleChange, { kind: 'remove' }>,
  owner: boolean,
): RoleRefusal | null {
  if (move_to === undefined) return null
  if (move_to === role)
    return { code: 'invalid_change', problems: [{ at: 'move_to', rule: 'same_role' }] }
  const target = before.rightsOf(move_to).role
  if (target === undefined) return { code: 'role_unknown', role: move_to }
  return !owner && isRestrictedRole(target) ? { code: 'role_not_allowed', role: move_to } : null
}

/** The names of a role are in the languages of the project and in no other: nobody would ever see that one. */
function refuseLanguage(before: RoleVersion, change: RoleChange): RoleRefusal | null {
  const languages = strings(get(get(before.definition, 'project'), 'languages'))
  const texts = ['label', 'description'].flatMap((part) =>
    keys(get(change as unknown as JsonObject, part)).map((language) => ({ part, language })),
  )
  const wrong = texts.filter(({ language }) => !languages.includes(language))
  if (wrong.length === 0) return null
  const problems = wrong.map(({ part, language }) => ({
    at: `${part}/${language}`,
    rule: 'unknown_language',
  }))
  return { code: 'invalid_change', problems }
}

function refuseBefore(
  before: RoleVersion,
  change: RoleChange,
  person: AccessPerson,
): RoleRefusal | null {
  const target = 'role' in change ? change.role : undefined
  const named = change.kind === 'copy' ? change.from : target
  const barred = refuseTarget(before, person, undefined)
  if (barred !== null) return barred
  if (named !== undefined && before.rightsOf(named).role === undefined)
    return { code: 'role_unknown', role: named }
  const untouchable = refuseTarget(before, person, target)
  if (untouchable !== null) return untouchable
  const foreign = refuseLanguage(before, change)
  if (foreign !== null) return foreign
  if (change.kind === 'create' || change.kind === 'copy') return refuseNew(before, change)
  if (change.kind === 'remove') return refuseMove(before, change, person.accountOwner)
  if (change.kind !== 'rename') return null
  const taken = roleNamed(before.definition, change.label, change.role)
  return taken === undefined ? null : { code: 'role_name_taken', role: taken }
}

function draft(
  before: RoleVersion,
  change: RoleChange,
  id: string,
  person: AccessPerson,
): Draft | Refused {
  const { definition } = before
  switch (change.kind) {
    case 'create':
      return createRole(definition, id, change)
    case 'copy':
      return { ok: true, ...copyRole(before, { id, change, person }) }
    case 'rename':
      return renameRole(definition, change)
    case 'grants':
      return changeGrants(definition, change)
    case 'remove':
      return removeRole(definition, change.role)
  }
}

/** Where the source has a duty; the lists that are copied are not among them. */
const dutiesOf = ({ places }: RoleVersion, role: string): Pick<RoleEffect, 'duties_left'> => ({
  duties_left: places
    .filter(({ kind, roles }) => kind !== 'edit' && kind !== 'person' && roles.includes(role))
    .map(dutyOf),
})

/**
 * `newRole`: the id of the role that is made (create, copy), from the caller. RangeError when it is no id or in use: the
 * caller makes it at random, so that is not something a person did.
 */
export function planRoleChange(
  definition: JsonObject,
  change: RoleChange,
  { person, newRole }: { person: AccessPerson; newRole: string },
): RolePlan | Refused {
  const before = roleVersion(definition)
  const isNew = change.kind === 'create' || change.kind === 'copy'
  const role = isNew ? newRole : change.role
  if (isNew && (NEW_ID.exec(newRole) === null || before.rightsOf(newRole).role !== undefined))
    throw new RangeError(`'${newRole}' cannot be the id of a new role`)
  const no = refuseBefore(before, change, person)
  if (no !== null) return refused(no)
  const made = draft(before, change, role, person)
  if (!made.ok) return made
  const plan = finish(before, made, person, role)
  if (!plan.ok || change.kind !== 'copy') return plan
  return { ...plan, effect: { ...plan.effect, ...dutiesOf(before, change.from) } }
}
