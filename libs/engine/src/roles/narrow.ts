/**
 * A role written narrower, until it no longer gives certain rights (decision 0014 §13). Used for the copy of a role a
 * manager cannot give as it is. Where a right cannot be taken out alone, more goes with it, never less.
 */
import { setIn } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, get, has, strings } from '@qualitek/definition/json'
import type { CompiledType, RoleRecord } from '../access/types.ts'
import type { Right, RoleVersion } from './rights.ts'

/** No list of fields names them. */
const ALWAYS_RETURNED = ['id', 'version']

type RightOf<K extends Right['kind']> = Extract<Right, { kind: K }>

const ofKind = <K extends Right['kind']>(rights: readonly Right[], kind: K): RightOf<K>[] =>
  rights.filter((right): right is RightOf<K> => right.kind === kind)

const listOf = (role: JsonObject, name: string, type: string): string[] =>
  strings(get(get(role, name), type))

/** `paths` in the role's field list of the type, or no such list. */
function setList(
  role: JsonObject,
  name: string,
  type: string,
  paths: readonly string[] | undefined,
): JsonObject {
  const lists = has(role, name) ? role : setIn(role, [name], {})
  return setIn(lists, [name, type], paths === undefined ? undefined : [...new Set(paths)])
}

function dropPowers(role: JsonObject, missing: readonly Right[]): JsonObject {
  const levels = ofKind(missing, 'definition').map(({ level }) => level)
  const modules = ofKind(missing, 'module').map(({ module }) => module)
  const kept = arr(get(role, 'modules')).filter((m) => !modules.includes(m as string))
  const powers: Record<string, JsonValue> = {
    ...(levels.includes('edit') ? { definition: 'view' } : {}),
    ...(levels.includes('view') ? { definition: 'none' } : {}),
    ...(ofKind(missing, 'manage_users').length > 0 ? { manage_users: false } : {}),
    ...(ofKind(missing, 'ai_spend').length > 0 ? { ai_spend: false } : {}),
    ...(modules.length > 0 ? { modules: kept } : {}),
  }
  return Object.entries(powers).reduce((r, [key, value]) => setIn(r, [key], value), role)
}

function dropActions(role: JsonObject, missing: readonly Right[]): JsonObject {
  return ofKind(missing, 'record').reduce((r, { type, action }) => {
    const left = strings(get(get(r, 'records'), type)).filter((a) => a !== action)
    // nothing can be done with a record that is not read
    const kept = left.includes('read') ? left : []
    return setIn(r, ['records', type], kept.length > 0 ? kept : undefined)
  }, role)
}

/** The container of a part that is missing too is not named: the parts say which of it is. */
function namedPaths(
  type: CompiledType | undefined,
  missing: ReadonlySet<string>,
  seen: boolean,
): string[] {
  return [...missing].filter((path) => {
    const [head = '', part] = path.split('.')
    const field = type?.fields.get(head)
    if (field === undefined) return true
    // a container is seen with any of its parts, and a link is written by itself: then it goes as a whole
    const whole = seen || field.kind === 'link'
    if (part !== undefined) return !(whole && missing.has(head))
    return whole || ![...field.inner.values()].some((f) => missing.has(f.path))
  })
}

/**
 * Of the fields that are missing, those to hide: one worked out from another of them goes with it by itself, and comes
 * back with it.
 */
function sources(missing: readonly RightOf<'field'>[], version: RoleVersion): RightOf<'field'>[] {
  const { dependencies } = version.model()
  const gone = new Set(missing.map(({ type, path }) => `${type} ${path}`))
  return missing.filter(({ type, path }) => {
    const from = dependencies[type]?.[path]?.fields ?? []
    return !from.some(([t, p]) => gone.has(`${t} ${p}`))
  })
}

/** The missing fields into one of the role's lists, each under its type. */
function listFields(
  role: JsonObject,
  name: 'hidden_fields' | 'readonly_fields',
  missing: readonly RightOf<'field'>[],
  { compiled }: RoleVersion,
): JsonObject {
  const byType = Map.groupBy(missing, ({ type }) => type)
  return [...byType].reduce((r, [type, rights]) => {
    const paths = new Set(rights.map(({ path }) => path))
    const more = namedPaths(compiled.types.get(type), paths, name === 'hidden_fields')
    return setList(r, name, type, [...listOf(r, name, type), ...more])
  }, role)
}

const withoutExport = (role: JsonObject, files: readonly { readonly type: string }[]): JsonObject =>
  dropActions(
    role,
    files.map(({ type }) => ({ kind: 'record', type, action: 'export', module: true })),
  )

function dropFields(role: JsonObject, missing: readonly Right[], version: RoleVersion): JsonObject {
  const fields = ofKind(missing, 'field')
  const read = fields.filter(({ action }) => action === 'read')
  if (read.length > 0) return listFields(role, 'hidden_fields', sources(read, version), version)
  // seen on the screen but not in a file: the copy exports nothing of the type
  const files = fields.filter(({ action }) => action === 'export')
  if (files.length > 0) return withoutExport(role, files)
  return listFields(role, 'readonly_fields', fields, version)
}

/** The containers and types left open to fields added later, those the role may not leave open among them closed. */
function nameToday(
  role: JsonObject,
  type: string,
  closed: readonly (string | null)[],
  { compiled, seen }: { compiled: CompiledType | undefined; seen: RoleRecord },
): JsonObject {
  const listed = has(get(role, 'visible_fields'), type)
    ? listOf(role, 'visible_fields', type)
    : undefined
  const paths = [...(compiled?.fields.values() ?? [])].flatMap(({ path, inner }) => {
    if (!seen.visible.has(path) || ALWAYS_RETURNED.includes(path)) return []
    const parts = [...inner.values()].map((part) => part.path).filter((p) => seen.visible.has(p))
    const open = !closed.includes(path) && (listed === undefined || listed.includes(path))
    return inner.size === 0 || open ? [path] : parts
  })
  return setList(role, 'visible_fields', type, paths)
}

/**
 * Fields added later, for a person who would not see or write one added tomorrow. A container that is empty for the
 * role today is closed as a whole; otherwise the role is told which fields it sees, and that is all of them.
 */
function dropLaterFields(
  role: JsonObject,
  missing: readonly Right[],
  { version, id }: { version: RoleVersion; id: string },
): JsonObject {
  const later = ofKind(missing, 'later_fields')
  const read = later.filter(({ action }) => action === 'read')
  const files = later.filter(({ action }) => action === 'export')
  if (read.length === 0 && files.length > 0) return withoutExport(role, files)
  const byType = Map.groupBy(read.length > 0 ? read : later, ({ type }) => type)
  return [...byType].reduce((r, [type, rights]) => {
    const seen = version.compiled.roles.get(id)?.records.get(type)
    if (seen === undefined) return r
    const within = rights.map((right) => right.within)
    const now = read.length > 0 ? seen.visible : seen.writable
    const isEmpty = (path: string | null): path is string =>
      path !== null && ![...now].some((p) => p === path || p.startsWith(`${path}.`))
    const name = read.length > 0 ? 'hidden_fields' : 'readonly_fields'
    return within.every(isEmpty)
      ? setList(r, name, type, [...listOf(r, name, type), ...within])
      : nameToday(r, type, within, { compiled: version.compiled.types.get(type), seen })
  }, role)
}

/**
 * The role without those of the missing rights that come first: a module before the actions it opens, an action before
 * its fields. What is still missing then is asked anew.
 */
export function dropMissing(
  role: JsonObject,
  missing: readonly Right[],
  at: { version: RoleVersion; id: string },
): JsonObject {
  const [actions, fields] = [ofKind(missing, 'record'), ofKind(missing, 'field')]
  const powers = missing.filter(
    ({ kind }) => !['record', 'field', 'later_fields', 'list'].includes(kind),
  )
  if (powers.length > 0) return dropPowers(role, powers)
  if (actions.length > 0) return dropActions(role, actions)
  if (fields.length > 0) return dropFields(role, fields, at.version)
  return dropLaterFields(role, missing, at)
}
