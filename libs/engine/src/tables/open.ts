/**
 * Who gets a column that is added (decision 0031 §4 and "6b-3'ün tarifi"): the house as it reads and writes its records,
 * a role outside it only what somebody opens to it. What a person can open is asked with the rules of the page of the
 * roles (decision 0014 §12): whoever could not give a right there cannot give it here.
 */
import { setIn } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { entries, get, has, strings } from '@qualitek/definition/json'
import type { AccessPerson } from '../access/index.ts'
import { giveableRights, refuseTarget } from '../roles/permission.ts'
import { rightSet, rightsWithout, roleVersion } from '../roles/rights.ts'
import type { Right, RoleVersion } from '../roles/rights.ts'
import type { ColumnRight, OpenColumn } from './column.ts'
import { readersOf } from './effect.ts'
import type { FieldOf } from './names.ts'
import { isOutsideRole } from './outside-role.ts'
import { invalid } from './refusal.ts'
import type { Refused } from './refusal.ts'

type FieldList = 'hidden_fields' | 'readonly_fields' | 'visible_fields'
export type Opened = ReadonlyMap<string, ColumnRight>

/**
 * The lists of the role that name the field. Hidden from every role outside the house it is not opened to: also from one
 * that does not read the records today, for somebody may let it read them later, and from one that names the fields it
 * sees, for somebody may take that list away. One that only sees it is written down as such even if it changes no record
 * today, for the same reason.
 */
function listsNaming(role: JsonValue, type: string, right: ColumnRight | undefined): FieldList[] {
  const isOutside = isOutsideRole(role)
  if (isOutside && right === undefined) return ['hidden_fields']
  return [
    ...(isOutside && right === 'see' ? (['readonly_fields'] as const) : []),
    ...(has(get(role, 'visible_fields'), type) ? (['visible_fields'] as const) : []),
  ]
}

/** Whether the lists of the role name the whole group of a field that is in one: 'sides' of 'sides.heat'. */
const namesGroup = (list: JsonValue | undefined, type: string, field: string): boolean => {
  const [group = '', part] = field.split('.')
  return part !== undefined && strings(get(list, type)).includes(group)
}

/** The definition with the field written into its roles; `opened` says nothing of the house. */
export function withRoles(
  definition: JsonObject,
  { type, field }: FieldOf,
  opened: Opened,
): JsonObject {
  return entries(get(definition, 'roles')).reduce(
    (d, [id, role]) =>
      listsNaming(role, type, opened.get(id))
        // a role that is shown the group is shown what is added to it
        .filter((list) => list !== 'visible_fields' || !namesGroup(get(role, list), type, field))
        .reduce(
          (all, list) =>
            setIn(all, ['roles', id, list], {
              ...(get(role, list) as JsonObject | undefined),
              [type]: [...strings(get(get(role, list), type)), field],
            }),
          d,
        ),
    definition,
  )
}

/** One answer for whatever is wrong with it: nobody is told which roles there are, nor why one cannot be opened. */
const refusedOpen = (): Refused => invalid('open', 'enum')

/** What is asked for, each role once and none but those outside the house. */
export function openedIn(
  definition: JsonObject,
  open: readonly OpenColumn[],
): { readonly ok: true; readonly opened: Opened } | Refused {
  const roles = get(definition, 'roles')
  const opened = new Map(open.map(({ role, may }) => [role, may]))
  const isKnown = open.every(({ role }) => has(roles, role) && isOutsideRole(get(roles, role)))
  return isKnown && opened.size === open.length ? { ok: true, opened } : refusedOpen()
}

/** What the question is asked of: the column hidden from all outside the house, and open to all of them. */
export interface Opening {
  readonly at: FieldOf
  readonly opened: Opened
  readonly closed: RoleVersion
  readonly wide: RoleVersion
}

/** `without`: the definition with the column and before any role names it. `closed`: worked out already. */
export function openingOf(
  without: JsonObject,
  { at, opened, closed }: Pick<Opening, 'at' | 'opened'> & { readonly closed?: RoleVersion },
): Opening {
  const outside = entries(get(without, 'roles')).filter(([, role]) => isOutsideRole(role))
  const all = new Map(outside.map(([id]) => [id, 'write'] as const))
  return {
    at,
    opened,
    closed: closed ?? roleVersion(withRoles(without, at, new Map())),
    wide: roleVersion(withRoles(without, at, all)),
  }
}

const isSeeing = (right: Right): boolean =>
  right.kind === 'field' && (right.action === 'read' || right.action === 'export')

/**
 * What the person can give each role that reads the records; a role that is not in it gets nothing.
 *
 * It is the answer for a definition in which that role alone is open, without making one for each: what a role gives
 * does not depend on the others, and what the person has himself is read where everything is closed. Read from `wide`,
 * somebody of another company would have the column by a role of his own and could give it on.
 */
export function mayOpen(
  { at, closed, wide }: Opening,
  person: AccessPerson,
): ReadonlyMap<string, readonly ColumnRight[]> {
  const giveable = giveableRights(closed, person)
  const rights = (role: string, writes: boolean): readonly ColumnRight[] => {
    if (refuseTarget(closed, person, role) !== null) return []
    const gained = (): readonly Right[] =>
      rightsWithout(wide.rightsOf(role).rights, closed.rightsOf(role).rights)
    const missing = giveable === null ? [] : rightsWithout(rightSet(gained()), giveable)
    if (missing.some(isSeeing)) return []
    return writes && missing.length === 0 ? ['see', 'write'] : ['see']
  }
  return new Map(
    readersOf(wide.definition, wide.compiled, at)
      .filter(({ role: { role } }) => isOutsideRole(wide.rightsOf(role).role))
      // one the whole group is hidden from would not see it, whatever is opened
      .map(({ role: { role }, sees, writes }) => [role, sees ? rights(role, writes) : []]),
  )
}

/**
 * Whether the person can give what is asked for; null: yes. Asked again under the lock with the roles the person has
 * then, as checkRoleRights is.
 */
export function checkOpened(
  { opening }: { readonly opening: Opening },
  person: AccessPerson,
): Refused | null {
  if (opening.opened.size === 0) return null
  const may = mayOpen(opening, person)
  const isGiven = [...opening.opened].every(([role, right]) => may.get(role)?.includes(right))
  return isGiven ? null : refusedOpen()
}
