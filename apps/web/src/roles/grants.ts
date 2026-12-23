import type { FieldsByType, RecordAction } from '../api/role-parts.ts'
import type { ProjectRoles, RoleDetails, RoleGrants } from '../api/roles-client.ts'

// The boxes of a role as the lists the server takes (decision 0014, section 5). Nothing here decides
// what somebody may do: a list is read into boxes, and a box that is pressed is written back.

export type RecordType = ProjectRoles['types'][number]
export type Field = RecordType['fields'][number]
export type FieldPart = Field['parts'][number]
export type PartyKindOfRole = RoleDetails['partyKind']

/** Everything the boxes of a role say. */
export interface Rights {
  readonly grants: RoleGrants
  /** The fields with a list of writers of their own in whose list the role is. */
  readonly editable: FieldsByType
}

export const rightsOf = ({ grants, editableFields }: RoleDetails): Rights => ({
  grants,
  editable: editableFields,
})

/** What a role made from nothing starts with: nothing, and hidden what others do not see either. */
export const emptyRights = ({ startsHidden }: ProjectRoles): Rights => ({
  grants: {
    party_scope: 'all',
    modules: [],
    records: {},
    hidden_fields: startsHidden,
    definition: 'none',
    ai_spend: false,
    manage_users: false,
  },
  editable: {},
})

const NO_PATHS: readonly string[] = []

export const pathsOf = (lists: FieldsByType | undefined, type: string): readonly string[] =>
  lists !== undefined && Object.hasOwn(lists, type) ? (lists[type] ?? NO_PATHS) : NO_PATHS

/** The lists with this one; an empty one goes, unless being there says something (`keepEmpty`). */
export function withPaths(
  lists: FieldsByType | undefined,
  type: string,
  paths: readonly string[],
  keepEmpty = false,
): FieldsByType {
  const others = Object.entries(lists ?? {}).filter(([name]) => name !== type)
  const own: [string, string[]][] = paths.length > 0 || keepEmpty ? [[type, [...paths]]] : []
  return Object.fromEntries([...others, ...own])
}

const containerOf = (path: string): string => path.split('.')[0] ?? path

/** A list names a field itself, or the group, link or table it is in. */
const covers = (list: readonly string[], path: string): boolean =>
  list.includes(path) || list.includes(containerOf(path))

/** The list with or without one path of the field; a container left in part is written as parts. */
export function listWith(
  list: readonly string[],
  field: Field,
  path: string,
  wanted: boolean,
): readonly string[] {
  const parts = field.parts.map((part) => part.path)
  if (path === field.path) {
    const others = list.filter((name) => name !== path && !parts.includes(name))
    return wanted ? [...others, path] : others
  }
  if (wanted) return covers(list, path) ? list : [...list, path]
  const written = list.includes(field.path) ? [...list, ...parts] : list
  return [...new Set(written)].filter((name) => name !== path && name !== field.path)
}

// ---- Seeing a field ----

export function sees({ grants }: Rights, type: string, { path, alwaysSeen }: FieldPart): boolean {
  if (alwaysSeen) return true
  if (covers(pathsOf(grants.hidden_fields, type), path)) return false
  if (!namesWhatIsSeen(grants, type)) return true
  const shown = pathsOf(grants.visible_fields, type)
  return covers(shown, path) || shown.some((name) => name.startsWith(`${path}.`))
}

/** The role sees only the fields it names: one that is added later starts hidden. */
export const namesWhatIsSeen = (grants: RoleGrants, type: string): boolean =>
  grants.visible_fields !== undefined && Object.hasOwn(grants.visible_fields, type)

export function withSeen(
  rights: Rights,
  type: string,
  field: Field,
  { path, on }: { readonly path: string; readonly on: boolean },
): Rights {
  const { grants } = rights
  const names = namesWhatIsSeen(grants, type)
  const hidden = pathsOf(grants.hidden_fields, type)
  // Where the role names what it sees, a field is hidden by not being named.
  const hides = names && !on ? hidden : listWith(hidden, field, path, !on)
  const next = { ...grants, hidden_fields: withPaths(grants.hidden_fields, type, hides) }
  if (!names) return { ...rights, grants: next }
  const shown = listWith(pathsOf(grants.visible_fields, type), field, path, on)
  return {
    ...rights,
    grants: { ...next, visible_fields: withPaths(grants.visible_fields, type, shown, true) },
  }
}

// ---- Writing a field ----

/** The box for writing is ticked; that the role changes records at all is asked beside it. */
export function writes(rights: Rights, type: string, field: FieldPart): boolean {
  if (field.writers === 'platform' || !sees(rights, type, field)) return false
  if (covers(pathsOf(rights.grants.readonly_fields, type), field.path)) return false
  if (field.writers === 'role') return true
  return !waitsForUpdate(rights, type, field) && pathsOf(rights.editable, type).includes(field.path)
}

/** Only a role that changes the records can be in the field's own list of writers. */
export const waitsForUpdate = (rights: Rights, type: string, { writers }: FieldPart): boolean =>
  writers === 'listed' && !actionsOf(rights, type).includes('update')

/**
 * The table a link points to, when the role does not see its records: there is nothing to choose then,
 * and nothing of the link can be changed. The right itself stays as it is saved; it counts again as
 * soon as the records are seen, for which their module is not needed (decision 0014, section 15).
 */
export function unseenTarget(rights: Rights, field: Field, part: FieldPart): string | null {
  const target = part.to ?? field.to
  return target === null || actionsOf(rights, target).includes('read') ? null : target
}

export function withWritten(
  rights: Rights,
  type: string,
  field: Field,
  { part, on }: { readonly part: FieldPart; readonly on: boolean },
): Rights {
  const { path, writers } = part
  const { grants, editable } = on ? withSeen(rights, type, field, { path, on }) : rights
  const readonly = pathsOf(grants.readonly_fields, type)
  // A field with a list of its own is given by that list; the role's own list must not close it.
  const closes = writers === 'listed' && !on ? readonly : listWith(readonly, field, path, !on)
  const listed = pathsOf(editable, type).filter((name) => name !== path)
  return {
    grants: { ...grants, readonly_fields: withPaths(grants.readonly_fields, type, closes) },
    editable:
      writers === 'listed' ? withPaths(editable, type, on ? [...listed, path] : listed) : editable,
  }
}

// ---- Modules and actions ----

export const actionsOf = ({ grants }: Rights, type: string): readonly RecordAction[] =>
  Object.hasOwn(grants.records, type) ? (grants.records[type] ?? []) : []

export const hasModule = ({ grants }: Rights, module: string | null): boolean =>
  module === null || grants.modules.includes(module)

const WRITING: readonly RecordAction[] = ['create', 'update', 'import']
/** Whether the role writes to these records at all; otherwise a box for writing means nothing. */
export const writesRecords = (rights: Rights, type: string): boolean =>
  actionsOf(rights, type).some((action) => WRITING.includes(action))

const withActions = (rights: Rights, type: string, actions: readonly RecordAction[]): Rights => {
  const others = Object.entries(rights.grants.records).filter(([name]) => name !== type)
  const own: [string, RecordAction[]][] = actions.length > 0 ? [[type, [...actions]]] : []
  return {
    ...rights,
    grants: { ...rights.grants, records: Object.fromEntries([...others, ...own]) },
  }
}

/** Nothing can be done with a record that is not seen: seeing comes and goes with the rest. */
export function withAction(
  rights: Rights,
  type: RecordType,
  action: RecordAction,
  on: boolean,
): Rights {
  const now = actionsOf(rights, type.id)
  if (!on && action === 'read') return withActions(rights, type.id, [])
  const wanted = on ? [...now, 'read', action] : now.filter((one) => one !== action)
  return withActions(
    rights,
    type.id,
    type.actions.filter((one) => wanted.includes(one)),
  )
}

/** A module that is opened with nothing in it would show nothing: its records (`seen`) come with it. */
export function withModule(
  rights: Rights,
  module: string,
  on: boolean,
  seen: readonly RecordType[] = [],
): Rights {
  const others = rights.grants.modules.filter((id) => id !== module)
  const next: Rights = {
    ...rights,
    grants: { ...rights.grants, modules: on ? [...others, module] : others },
  }
  const isEmpty = seen.every((type) => actionsOf(rights, type.id).length === 0)
  return on && isEmpty ? seen.reduce((r, type) => withAction(r, type, 'read', true), next) : next
}

/** Fields hidden or closed for writing by the role, and those it names; for the line under a type. */
export function countFields(
  rights: Rights,
  type: RecordType,
): { readonly hidden: number; readonly readOnly: number } {
  const own = (field: Field): readonly FieldPart[] =>
    field.parts.length > 0 ? field.parts : [field]
  const all = type.fields.flatMap(own)
  const hidden = all.filter((field) => !sees(rights, type.id, field)).length
  const closed = pathsOf(rights.grants.readonly_fields, type.id)
  const readOnly = all.filter(
    (field) => sees(rights, type.id, field) && covers(closed, field.path),
  ).length
  return { hidden, readOnly }
}
