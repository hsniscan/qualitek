/**
 * effectiveAccess: what one person may do in a project, worked out anew for every request (decision 0014 §2). A right
 * is given by one role alone or by the ownership of the account; no role takes away what another gives.
 */
import { RecordGrant, ReferenceGrant } from './grant.ts'
import type { SeeAction } from './grant.ts'
import { canWait, fieldAt } from './fields.ts'
import { replacersOf } from './replace.ts'
import { isSubset } from './sets.ts'
import type {
  Access,
  AccessPerson,
  CompiledAccess,
  CompiledRole,
  CompiledType,
  DefinitionLevel,
  IgnoredRole,
  Permit,
  RecordAction,
  RoleRecord,
} from './types.ts'

const OWNER_ACTIONS: readonly RecordAction[] = ['read', 'export']
const FIELD_ACTIONS: readonly RecordAction[] = ['create', 'update', 'import']
/** They open new records: a permit for one party also says whose the record becomes, so none stands in for it. */
const OPENING_ACTIONS: readonly RecordAction[] = ['create', 'import']
const LEVELS: readonly DefinitionLevel[] = ['none', 'view', 'edit']
const NO_PATHS: ReadonlySet<string> = new Set()
const WRITES_NOTHING = { writable: NO_PATHS, loadable: NO_PATHS, proposable: NO_PATHS } as const

type ActiveRole = readonly [id: string, role: CompiledRole]

interface Roles {
  readonly active: readonly ActiveRole[]
  readonly ignored: readonly IgnoredRole[]
}

function rolesOf(compiled: CompiledAccess, person: AccessPerson): Roles {
  const ids = person.isMember ? [...new Set(person.roleKeys)].sort() : []
  const active: ActiveRole[] = []
  const ignored: IgnoredRole[] = []
  for (const id of ids) {
    const role = compiled.roles.get(id)
    if (role === undefined) ignored.push({ role: id, reason: 'unknown' })
    else if (role === null) ignored.push({ role: id, reason: 'broken' })
    else if (role.needsParty && person.partyId === null)
      ignored.push({ role: id, reason: 'party_missing' })
    else active.push([id, role])
  }
  return { active, ignored }
}

const ownerPermit = (type: CompiledType): Permit => ({
  role: null,
  reach: 'all',
  partyId: null,
  visible: type.allPaths,
  ...WRITES_NOTHING,
})

/** Whether `wide` gives everything `permit` does, on every record. */
function contains(wide: Permit, permit: Permit): boolean {
  return (
    wide.reach === 'all' &&
    isSubset(permit.visible, wide.visible) &&
    isSubset(permit.writable, wide.writable) &&
    isSubset(permit.loadable, wide.loadable) &&
    // whoever may upload it need not propose it
    isSubset(permit.proposable, new Set([...wide.proposable, ...wide.loadable]))
  )
}

/**
 * Without the permits another one contains: each permit left is one more set of ids for the row filter. Of two that
 * contain each other the first stays.
 */
function reduced(permits: readonly Permit[]): readonly Permit[] {
  return permits.filter(
    (p, i) => !permits.some((q, j) => j !== i && contains(q, p) && (j < i || !contains(p, q))),
  )
}

/** What a role gives on a record type for the question asked, or null. */
type Give = (record: RoleRecord) => Omit<Permit, 'role' | 'partyId'> | null

const giveAction =
  (action: RecordAction): Give =>
  ({ hasModule, actions, reach, visible, writable, loadable, proposable }) =>
    hasModule && actions.has(action)
      ? {
          ...{ reach: reach(action), visible },
          ...(FIELD_ACTIONS.includes(action) ? { writable, loadable, proposable } : WRITES_NOTHING),
        }
      : null

/** Seeing the type is enough for a step (decision 0007, 2), but only the ways that write make a record one's own work. */
const giveStep: Give = ({ hasModule, reach, visible }) =>
  hasModule ? { reach: reach('update'), visible, ...WRITES_NOTHING } : null

/**
 * Without the module of the type a linked record shows only its key (decision 0014 §4). In an export so does one of a
 * type the same role may not export: what it reads and what another role exports are not put together (§2).
 */
const giveReference =
  (key: readonly string[], action: SeeAction): Give =>
  ({ hasModule, actions, reach, visible }) => ({
    reach: reach('read'),
    visible:
      hasModule && actions.has(action) ? visible : new Set(key.filter((k) => visible.has(k))),
    ...WRITES_NOTHING,
  })

function rolePermits(
  { active, partyId }: { active: readonly ActiveRole[]; partyId: string | null },
  type: string,
  give: Give,
): readonly Permit[] {
  return active.flatMap(([id, role]): Permit[] => {
    const record = role.records.get(type)
    // the other actions mean nothing on a record that cannot be read
    const given = record?.actions.has('read') === true ? give(record) : null
    if (given === null || given.reach.length === 0) return []
    return [{ role: id, partyId: given.reach === 'all' ? null : partyId, ...given }]
  })
}

/** `make` once per key: the answer does not change while a request runs. */
function memo<K extends string, T>(make: (key: K) => T): (key: K) => T {
  const made = new Map<K, T>()
  return (key) => {
    if (!made.has(key)) made.set(key, make(key))
    return made.get(key) as T
  }
}

/** Whether the field asks this role for a yes: those that may upload it, or replace what stands there. */
function isAsked(
  compiled: CompiledAccess,
  { type, path }: { readonly type: string; readonly path: string },
  [id, role]: ActiveRole,
): boolean {
  const field = fieldAt(compiled.types.get(type), path)
  const record = role.records.get(type)
  const replacers = replacersOf(compiled, type, path)
  if (record === undefined || !replacers.every((roles) => roles.includes(id))) return false
  return field?.loaded === undefined
    ? replacers.length > 0 && record.writable.has(path)
    : record.loadable.has(path)
}

type Grants = Pick<Access, 'record' | 'importing' | 'deciding' | 'step' | 'reference'>

function grantsOf(
  compiled: CompiledAccess,
  person: AccessPerson,
  active: readonly ActiveRole[],
): Grants {
  const from = { active, partyId: person.partyId }
  const kept = (action: RecordAction, all: readonly Permit[]): readonly Permit[] =>
    OPENING_ACTIONS.includes(action) ? all : reduced(all)
  const permits = (
    typeId: string,
    owner: boolean,
    give: (type: CompiledType) => Give,
    action: RecordAction,
  ): readonly Permit[] | null => {
    const type = compiled.types.get(typeId)
    if (type === undefined) return null
    const given = rolePermits(from, typeId, give(type))
    const all = kept(action, owner ? [ownerPermit(type), ...given] : given)
    return all.length > 0 ? all : null
  }
  const records = memo((action: RecordAction) => {
    const owner = person.accountOwner && OWNER_ACTIONS.includes(action)
    return memo((type: string) => {
      const all = permits(type, owner, () => giveAction(action), action)
      return all && new RecordGrant(type, action, all)
    })
  })
  const importing: Access['importing'] = (type, action) => {
    // chosen before the permits are reduced: a wider one that imports nothing stands in for none of these
    const importers = rolePermits(from, type, giveAction('import')).map(({ role }) => role)
    const own = active.filter(([id]) => importers.includes(id))
    const all = kept(action, rolePermits({ ...from, active: own }, type, giveAction(action)))
    return all.length > 0 ? new RecordGrant(type, action, all) : null
  }
  const deciding = memo((type: string) =>
    memo((path: string) => {
      if (!canWait(compiled.types.get(type), path)) return null
      // chosen before the permits are reduced, as the importers are: a wider role that is not asked stands for none
      const asked = active.filter((role) => isAsked(compiled, { type, path }, role))
      const all = reduced(rolePermits({ ...from, active: asked }, type, giveAction('update')))
      return all.length > 0 ? new RecordGrant(type, 'update' as const, all) : null
    }),
  )
  const steps = memo((type: string) => {
    // every role stays: who may send a step is asked of each by its name
    const all = compiled.types.has(type) ? rolePermits(from, type, giveStep) : []
    return all.length > 0 ? new RecordGrant(type, 'step' as const, all) : null
  })
  const references = memo((action: SeeAction) =>
    memo((type: string) => {
      const give = ({ key }: CompiledType): Give => giveReference(key, action)
      const all = permits(type, person.accountOwner, give, action)
      return all && new ReferenceGrant(type, `reference_${action}`, all)
    }),
  )
  return {
    // a grant is kept under the action it was made for
    record: <A extends RecordAction>(type: string, action: A) =>
      records(action)(type) as RecordGrant<A> | null,
    importing,
    deciding: (type, path) => deciding(type)(path),
    step: steps,
    reference: <A extends SeeAction>(type: string, action?: A) =>
      references(action ?? 'read')(type) as ReferenceGrant<A> | null,
  }
}

export function effectiveAccess(compiled: CompiledAccess, person: AccessPerson): Access {
  const { accountOwner } = person
  const { active, ignored } = rolesOf(compiled, person)
  const roles = active.map(([, role]) => role)
  const level = Math.max(0, ...roles.map((role) => LEVELS.indexOf(role.definition)))
  return Object.freeze({
    definition: accountOwner ? 'edit' : (LEVELS[level] ?? 'none'),
    manageRoles: accountOwner || roles.some((role) => role.managesRoles),
    people: person.people,
    modules: new Set([
      ...(accountOwner ? compiled.modules : []),
      ...roles.flatMap((role) => [...role.modules]),
    ]),
    ...grantsOf(compiled, person, active),
    ignoredRoles: ignored,
    roles: new Set(active.map(([id]) => id)),
    compiled,
  })
}

/** The grant, or why there is none: what the person does not see does not exist (decision 0014 §3). */
export function askRecord<A extends RecordAction>(
  access: Access,
  type: string,
  action: A,
): RecordGrant<A> | { readonly code: 'not_found' | 'forbidden' } {
  if (access.record(type, 'read') === null) return { code: 'not_found' }
  return access.record(type, action) ?? { code: 'forbidden' }
}
