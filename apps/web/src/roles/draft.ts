import type { FieldsByType } from '../api/role-parts.ts'
import type { ProjectRoles, RoleChange, RoleGrants } from '../api/roles-client.ts'
import { giveableOf, type Giveable } from './giveable.ts'
import {
  actionsOf,
  hasModule,
  pathsOf,
  rightsOf,
  sees,
  withAction,
  withPaths,
  withSeen,
  type Field,
  type PartyKindOfRole,
  type RecordType,
  type Rights,
} from './grants.ts'

// What somebody has changed and not saved. It is kept as "from this to that", so that it can be put on
// top of the roles as they are when somebody else has changed them meanwhile: sent as it stands, it
// would take their change back without anybody noticing.

/** Changed boxes of a role that is there. */
export interface RoleEdit {
  readonly was: Rights
  readonly now: Rights
}

export type Names = Readonly<Record<string, string>>

/** A role that is not there yet. */
export interface NewRole {
  /** The role it is a copy of; null: made from nothing. */
  readonly from: string | null
  /** Per language of the project. */
  readonly label: Names
  readonly description: Names
  readonly partyKind: PartyKindOfRole | null
  /** What the boxes said when the form was opened. */
  readonly start: Rights
  /** A copy without some of what the role gives: the person does not have it. */
  readonly isNarrower: boolean
  readonly rights: Rights
}

// ---- The same rights, however they are written ----

const sortedLists = (lists: FieldsByType | undefined, keepEmpty = false): unknown =>
  Object.entries(lists ?? {})
    .filter(([, paths]) => keepEmpty || paths.length > 0)
    .map(([type, paths]) => [type, [...paths].sort()] as const)
    .sort(([a], [b]) => (a < b ? -1 : 1))

const written = ({ grants, editable }: Rights): string =>
  JSON.stringify([
    grants.party_scope,
    [...grants.modules].sort(),
    sortedLists(grants.records),
    sortedLists(grants.hidden_fields),
    sortedLists(grants.readonly_fields),
    // Empty, it says that no field is seen.
    sortedLists(grants.visible_fields, true),
    grants.definition,
    grants.ai_spend,
    grants.manage_users === true,
    sortedLists(editable),
  ])

export const sameRights = (a: Rights, b: Rights): boolean => written(a) === written(b)

// ---- Putting a change on top of newer roles ----

const mergedList = <T>(was: readonly T[], mine: readonly T[], now: readonly T[]): readonly T[] => [
  ...now.filter((one) => mine.includes(one) || !was.includes(one)),
  ...mine.filter((one) => !was.includes(one) && !now.includes(one)),
]

type Lists<T> = Readonly<Record<string, readonly T[]>>

function mergedLists<T>(
  was: Lists<T> = {},
  mine: Lists<T> = {},
  now: Lists<T> = {},
): Record<string, T[]> {
  const of = (lists: Lists<T>, type: string): readonly T[] =>
    Object.hasOwn(lists, type) ? (lists[type] ?? []) : []
  const types = [...new Set([...Object.keys(now), ...Object.keys(mine)])]
  const lists = types.map((type): [string, T[]] => [
    type,
    [...mergedList(of(was, type), of(mine, type), of(now, type))],
  ])
  return Object.fromEntries(lists.filter(([, list]) => list.length > 0))
}

/** Without what is left of a type one of the two stopped seeing. */
const seenRecords = (records: RoleGrants['records']): RoleGrants['records'] =>
  Object.fromEntries(Object.entries(records).filter(([, actions]) => actions.includes('read')))

/** Where the role names what it sees now; whether it does is not changed on this page. */
const named = (
  all: FieldsByType,
  now: RoleGrants['visible_fields'],
): Pick<RoleGrants, 'visible_fields'> => {
  if (now === undefined) return {}
  const lists = Object.keys(now).map((type) => [type, all[type] ?? []] as const)
  return { visible_fields: Object.fromEntries(lists) }
}

const changed = <T>(was: T, mine: T, now: T): T => (mine === was ? now : mine)

type FieldList = 'hidden_fields' | 'readonly_fields' | 'visible_fields'

/**
 * A group one of the two has taken apart is taken apart in all three before they are merged: name by
 * name, the parts that each of them closed would otherwise both be open again. A link is more than its
 * parts: hidden or closed by its name it stays under it, and what somebody else opened in it is lost.
 */
function splitLists(
  name: FieldList,
  all: readonly [Rights, Rights, Rights],
  types: readonly RecordType[],
): readonly [FieldsByType, FieldsByType, FieldsByType] {
  const lists = all.map(({ grants }) => grants[name] ?? {})
  const isSplit = (type: string, { kind, parts }: Field): boolean =>
    (name === 'visible_fields' || kind !== 'link') &&
    lists.some((list) => parts.some(({ path }) => pathsOf(list, type).includes(path)))
  const splits = new Map(
    types.map(({ id, fields }) => [id, fields.filter((field) => isSplit(id, field))] as const),
  )
  const parted = (list: FieldsByType): FieldsByType =>
    Object.fromEntries(
      Object.entries(list).map(([type, paths]) => [
        type,
        paths.flatMap((path) => {
          const field = splits.get(type)?.find((one) => one.path === path)
          return field === undefined ? [path] : field.parts.map((part) => part.path)
        }),
      ]),
    )
  const [was = {}, mine = {}, now = {}] = lists.map(parted)
  return [was, mine, now]
}

/** The rights as they are now, with what was changed here. */
export function onTopOf(now: Rights, edit: RoleEdit, types: readonly RecordType[]): Rights {
  const { was, now: mine } = edit
  if (sameRights(was, now)) return mine
  const [a, b, c] = [was.grants, mine.grants, now.grants]
  const fields = (name: FieldList): Record<string, string[]> =>
    mergedLists(...splitLists(name, [was, mine, now], types))
  const grants: RoleGrants = {
    party_scope: changed(a.party_scope, b.party_scope, c.party_scope),
    modules: [...mergedList(a.modules, b.modules, c.modules)],
    records: seenRecords(mergedLists(a.records, b.records, c.records)),
    hidden_fields: fields('hidden_fields'),
    readonly_fields: fields('readonly_fields'),
    ...named(fields('visible_fields'), c.visible_fields),
    definition: changed(a.definition, b.definition, c.definition),
    ai_spend: changed(a.ai_spend, b.ai_spend, c.ai_spend),
    manage_users: changed(
      a.manage_users === true,
      b.manage_users === true,
      c.manage_users === true,
    ),
  }
  return { grants, editable: mergedLists(was.editable, mine.editable, now.editable) }
}

// ---- What is sent ----

/**
 * A role that does not change the records of a type any more is no writer of its fields either: left
 * in their lists the server would refuse the whole change, and nobody would know which box is meant.
 */
function writable(rights: Rights, { types }: ProjectRoles): FieldsByType {
  const kept = types.filter(
    ({ id, module }) => hasModule(rights, module) && actionsOf(rights, id).includes('update'),
  )
  return Object.fromEntries(
    kept.flatMap(({ id }) => {
      const paths = pathsOf(rights.editable, id)
      return paths.length > 0 ? [[id, [...paths]] as const] : []
    }),
  )
}

export const grantsChange = (role: string, rights: Rights, roles: ProjectRoles): RoleChange => ({
  kind: 'grants',
  role,
  grants: rights.grants,
  editable_fields: writable(rights, roles),
})

/** Fields that would start hidden and that the boxes show: a new role has to ask for each. */
export function openedFields(rights: Rights, { startsHidden, types }: ProjectRoles): FieldsByType {
  return Object.fromEntries(
    types.flatMap(({ id, fields }) => {
      const hidden = pathsOf(startsHidden, id)
      const opened = fields.flatMap((field) => {
        const parts = [field, ...field.parts].filter(({ path }) => hidden.includes(path))
        return parts.flatMap((part): string[] => {
          if (!sees(rights, id, part)) return []
          const inside = part === field ? field.parts : []
          const seen = inside.filter((one) => sees(rights, id, one))
          return seen.length === inside.length ? [part.path] : seen.map(({ path }) => path)
        })
      })
      return opened.length > 0 ? [[id, opened] as const] : []
    }),
  )
}

/** The language names are typed in first: the reader's own where the project has it. */
export const firstLanguage = (languages: readonly string[], reader: string): string =>
  languages.includes(reader) ? reader : (languages[0] ?? reader)

/**
 * Every language of the project has a name: one left empty gets the one typed first. Never the other
 * way round: a description that was cleared would come back in another language.
 */
export function filledNames(
  names: Names,
  languages: readonly string[],
  first: string,
): Record<string, string> {
  const main = (names[first] ?? '').trim()
  return Object.fromEntries(
    languages.map((language) => {
      const own = (names[language] ?? '').trim()
      return [language, own === '' || main === '' ? main : own]
    }),
  )
}

/**
 * A copy as it is goes out as one: it also gets the places outside the boxes (decision 0014, §13). The
 * server copies the role as it is today, so today it has to be what the boxes say.
 */
export const isPlainCopy = ({ from, rights }: NewRole, roles: ProjectRoles): boolean =>
  roles.roles.some(({ id }) => id === from) &&
  sameRights(rights, copiedRights(roles, from ?? '', giveableOf(roles)))

export function newRoleChange(
  draft: NewRole & { readonly partyKind: PartyKindOfRole },
  roles: ProjectRoles,
  first: string,
): Extract<RoleChange, { readonly kind: 'create' | 'copy' }> {
  const { languages } = roles
  const names = {
    label: filledNames(draft.label, languages, first),
    description: filledNames(draft.description, languages, first),
  }
  if (draft.from !== null && isPlainCopy(draft, roles))
    return { kind: 'copy', from: draft.from, ...names }
  const { rights } = draft
  return {
    kind: 'create',
    ...names,
    party_kind: draft.partyKind,
    grants: rights.grants,
    editable_fields: writable(rights, roles),
    open_fields: openedFields(rights, roles),
  }
}

// ---- Starting a copy ----

/** The boxes of a role as a copy of it starts: without what the person cannot give. */
export function copiedRights(roles: ProjectRoles, source: string, giveable: Giveable): Rights {
  const role = roles.roles.find(({ id }) => id === source)
  if (role === undefined) throw new Error('there is no role to copy')
  const all = rightsOf(role)
  const { grants } = all
  const modules = grants.modules.filter(giveable.module)
  const isOpen = ({ module }: RecordType): boolean => module === null || modules.includes(module)
  const powers = {
    definition:
      grants.definition === 'edit' && !giveable.power('definition_edit')
        ? ('view' as const)
        : grants.definition,
    ai_spend: grants.ai_spend && giveable.power('ai_spend'),
    manage_users: grants.manage_users === true && giveable.power('manage_users'),
  }
  // A value that is only uploaded has a list and no box: left in, the server would refuse the copy.
  const editable = Object.fromEntries(
    Object.entries(all.editable)
      .map(([type, paths]) => [type, paths.filter((path) => giveable.listing(type, path))] as const)
      .filter(([, paths]) => paths.length > 0),
  )
  const start: Rights = { grants: { ...grants, modules, ...powers }, editable }
  return roles.types.reduce((rights, type) => {
    const actions = actionsOf(rights, type.id).filter(
      (one) => !giveable.action(type.id, one, isOpen(type)),
    )
    const narrower = actions.reduce((r, one) => withAction(r, type, one, false), rights)
    return type.fields.reduce(
      (r, field) =>
        [field, ...field.parts].reduce((r2, part) => {
          if (!sees(r2, type.id, part)) return r2
          if (!giveable.seeing(type.id, part.path)) {
            const unseen = withSeen(r2, type.id, field, { path: part.path, on: false })
            return notListed(unseen, type.id, part.path)
          }
          // Of a group its parts are asked one by one: closed as a whole, it would hide that one of them
          // is given all the same. A link is written by itself.
          const isGroup = part === field && field.kind !== 'link' && field.parts.length > 0
          if (isGroup || giveable.writing(type.id, part.path)) return r2
          return part.writers === 'listed'
            ? notListed(r2, type.id, part.path)
            : closedFor(r2, type.id, part.path)
        }, r),
      narrower,
    )
  }, start)
}

/** Out of the field's own list of writers. */
const notListed = (rights: Rights, type: string, path: string): Rights => ({
  ...rights,
  editable: withPaths(
    rights.editable,
    type,
    pathsOf(rights.editable, type).filter((one) => one !== path),
  ),
})

function closedFor(rights: Rights, type: string, path: string): Rights {
  const { grants } = rights
  const closed = pathsOf(grants.readonly_fields, type)
  if (closed.includes(path) || closed.includes(path.split('.')[0] ?? path)) return rights
  const lists = withPaths(grants.readonly_fields, type, [...closed, path])
  return { ...rights, grants: { ...grants, readonly_fields: lists } }
}
