/**
 * What a role gives, as a set of single rights (decision 0014 §12). Each stands for one thing one role lets its holder
 * do, so two sets can be compared: what the second has more is gained. Worked out from the compiled role, not from what
 * is written in it: a field hidden because it is worked out from a hidden one is hidden here too.
 *
 * Which records a right is about is not part of it: that is the scope of the whole role (RoleRights.scope).
 */
import { accessModel } from '@qualitek/definition'
import type { AccessModel, JsonObject, JsonValue } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import { compileAccess } from '../access/index.ts'
import type { CompiledAccess, DefinitionLevel, RecordAction, RoleRecord } from '../access/types.ts'
import { rolePlaces } from './role-lists.ts'
import type { RoleListKind, RolePlace } from './role-lists.ts'

export type FieldAction = Exclude<RecordAction, 'delete' | 'assign'>

export type Right =
  | { readonly kind: 'definition'; readonly level: Exclude<DefinitionLevel, 'none'> }
  | { readonly kind: 'manage_users' }
  | { readonly kind: 'ai_spend' }
  | { readonly kind: 'module'; readonly module: string }
  /**
   * `module`: whether the role has the module of the type. Without it the action is only written down; reading shows
   * the key of a linked record.
   */
  | {
      readonly kind: 'record'
      readonly type: string
      readonly action: RecordAction
      readonly module: boolean
    }
  /** Sees (read, export) or writes (create, update, import) the field. */
  | {
      readonly kind: 'field'
      readonly type: string
      readonly action: FieldAction
      readonly path: string
    }
  /** The action reaches fields added later by itself: those of the type, or the parts of `within`. */
  | {
      readonly kind: 'later_fields'
      readonly type: string
      readonly action: FieldAction
      readonly within: string | null
    }
  /** The role is in a list outside the roles; `at` is the address of the list. */
  | { readonly kind: 'list'; readonly list: RoleListKind; readonly at: string }

export type Rights = ReadonlyMap<string, Right>

export interface RoleRights {
  /** As written; undefined when there is no such role. */
  readonly role: JsonValue | undefined
  readonly scope: JsonValue | undefined
  readonly rights: Rights
}

/** A definition with everything asked about its roles, worked out once. */
export interface RoleVersion {
  readonly definition: JsonObject
  readonly compiled: CompiledAccess
  /** What the validator says about its fields; made when it is asked for. */
  readonly model: () => AccessModel
  readonly places: readonly RolePlace[]
  readonly rightsOf: (role: string) => RoleRights
}

const SEEING: readonly RecordAction[] = ['read', 'export']
const WRITING: readonly RecordAction[] = ['create', 'update', 'import']

const keyOf = (right: Right): string => Object.values(right).join(' ')

export const rightSet = (rights: Iterable<Right>): Rights =>
  new Map([...rights].map((right) => [keyOf(right), right]))

export const rightsWithout = (rights: Rights, gone: Rights): readonly Right[] =>
  [...rights].flatMap(([key, right]) => (gone.has(key) ? [] : [right]))

function powers(role: JsonValue | undefined): Right[] {
  const level = get(role, 'definition')
  const manages = get(role, 'manage_users')
  return [
    ...(level === 'view' || level === 'edit'
      ? [{ kind: 'definition', level: 'view' } as const]
      : []),
    ...(level === 'edit' ? [{ kind: 'definition', level } as const] : []),
    // an unexpected value counts, as in isRestrictedRole
    ...(manages !== undefined && manages !== false ? [{ kind: 'manage_users' } as const] : []),
    ...(get(role, 'ai_spend') !== false ? [{ kind: 'ai_spend' } as const] : []),
  ]
}

function recordRights(type: string, record: RoleRecord): Right[] {
  const { actions, hasModule, visible, writable, later } = record
  return [...actions].flatMap((action): Right[] => {
    const written: Right = { kind: 'record', type, action, module: false }
    // the other actions mean nothing on a record that cannot be read
    if (!hasModule || !actions.has('read')) return [written]
    const opened: Right = { ...written, module: true }
    const sees = SEEING.includes(action)
    if (!sees && !WRITING.includes(action)) return [written, opened]
    const about = { type, action: action as FieldAction }
    return [
      written,
      opened,
      ...[...(sees ? visible : writable)].map((path): Right => ({ kind: 'field', ...about, path })),
      ...[...(sees ? later.seen : later.written)].map((within): Right => ({
        kind: 'later_fields',
        ...about,
        within,
      })),
    ]
  })
}

function allRights(
  { definition, compiled, places }: Pick<RoleVersion, 'definition' | 'compiled' | 'places'>,
  id: string,
): RoleRights {
  const role = get(get(definition, 'roles'), id)
  if (role === undefined) return { role, scope: undefined, rights: new Map() }
  const { modules = [], records = [] } = compiled.roles.get(id) ?? {}
  const all = (): Right[] => [
    ...powers(role),
    ...[...modules].map((module): Right => ({ kind: 'module', module })),
    ...[...records].flatMap(([type, record]) => recordRights(type, record)),
    ...places
      .filter(({ roles }) => roles.includes(id))
      .map(({ kind, at }): Right => ({ kind: 'list', list: kind, at })),
  ]
  let made: Rights | undefined
  return {
    role,
    scope: get(role, 'party_scope'),
    // some thousand lines for each role: worked out when somebody asks for them, not to look at the role
    get rights() {
      return (made ??= rightSet(all()))
    },
  }
}

export function roleVersion(definition: JsonObject): RoleVersion {
  const version = {
    definition,
    compiled: compileAccess(definition),
    places: rolePlaces(definition),
  }
  const made = new Map<string, RoleRights>()
  const rightsOf = (id: string): RoleRights => {
    const known = made.get(id) ?? allRights(version, id)
    made.set(id, known)
    return known
  }
  let model: AccessModel | undefined
  return { ...version, rightsOf, model: () => (model ??= accessModel(definition)) }
}

/**
 * The same rights in fewer words, for people: what follows from another right of the list is left out. The fields of an
 * action, those of today and those added later, are named only when the action itself is not in the list.
 */
export function inShort(rights: readonly Right[]): readonly Right[] {
  const all = rightSet(rights)
  const listed = (right: Right): boolean => all.has(keyOf(right))
  return rights.filter((right) => {
    if (right.kind === 'definition')
      return right.level === 'edit' || !listed({ ...right, level: 'edit' })
    if (right.kind === 'record') return right.module || !listed({ ...right, module: true })
    if (right.kind !== 'field' && right.kind !== 'later_fields') return true
    const { type, action } = right
    return !listed({ kind: 'record', type, action, module: true })
  })
}
