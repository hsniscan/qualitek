import type { FieldsByType, RoleDuty, RoleListKind, RoleRight } from '../api/role-parts.ts'
import type { ProjectRoles } from '../api/roles-client.ts'
import type { MessageKey, Translate } from '../messages.ts'
import { fieldOfList } from './giveable.ts'
import { ACTION_KEY, type RoleNames } from './names.ts'

// A list of single rights in few lines (decision 0014, section 13): the tables somebody may do the
// same things with stand together, and what follows from another line is left out.

/** What it is about, and the things it is said of. */
export interface EffectLine {
  readonly term: string
  readonly items: readonly string[]
}

type RightOf<K extends RoleRight['kind']> = Extract<RoleRight, { kind: K }>
const ofKind = <K extends RoleRight['kind']>(rights: readonly RoleRight[], kind: K): RightOf<K>[] =>
  rights.filter((right): right is RightOf<K> => right.kind === kind)

export interface Wording {
  readonly t: Translate
  readonly names: RoleNames
  readonly roles: ProjectRoles
}

/** In the order of the page, which is the order people know them in. */
const inOrder = (ids: readonly string[], all: readonly { readonly id: string }[]): string[] => {
  const places = new Map(all.map(({ id }, index) => [id, index]))
  return ids.toSorted((a, b) => (places.get(a) ?? 0) - (places.get(b) ?? 0))
}

const line = (term: string, items: readonly string[]): readonly EffectLine[] =>
  items.length === 0 ? [] : [{ term, items: [...new Set(items)] }]

const DUTY_KEY: Readonly<Record<RoleListKind, MessageKey>> = {
  edit: 'roles_duty_edit',
  replace: 'roles_duty_replace',
  person: 'roles_duty_person',
  submit: 'roles_duty_submit',
  approve: 'roles_duty_approve',
  revoke: 'roles_duty_revoke',
  move: 'roles_duty_move',
  point: 'roles_duty_point',
  import: 'roles_duty_import',
  notify: 'roles_duty_notify',
}

/** Places where a role stands in a list, by what it does there. */
export function dutyLines(
  duties: readonly Pick<RoleDuty, 'kind' | 'labels'>[],
  { t, names }: Pick<Wording, 't' | 'names'>,
): readonly EffectLine[] {
  const byKind = Map.groupBy(duties, ({ kind }) => kind)
  return [...byKind].flatMap(([kind, list]) =>
    line(
      t(DUTY_KEY[kind]),
      list.map(({ labels }) => names.place(labels)),
    ),
  )
}

/** Fields by their table; a group whose parts are all named is named alone. */
export function fieldLines(
  fields: FieldsByType,
  term: (type: string) => string,
  { names }: Pick<Wording, 'names'>,
): readonly EffectLine[] {
  return Object.entries(fields).flatMap(([type, paths]) => {
    const alone = paths.filter((path) => {
      const [head = path] = path.split('.')
      return head === path || !paths.includes(head)
    })
    return line(
      term(names.type(type)),
      alone.map((path) => names.field(type, path)),
    )
  })
}

const byType = (
  rights: readonly { readonly type: string; readonly path: string }[],
): FieldsByType =>
  Object.fromEntries(
    [...Map.groupBy(rights, ({ type }) => type)].map(([type, list]) => [
      type,
      [...new Set(list.map(({ path }) => path))],
    ]),
  )

const has = (fields: FieldsByType, type: string, path: string): boolean =>
  Object.hasOwn(fields, type) && fields[type]?.includes(path) === true

function powerLines(rights: readonly RoleRight[], { t }: Wording): readonly EffectLine[] {
  const levels = ofKind(rights, 'definition').map(({ level }) =>
    t(level === 'edit' ? 'roles_power_definition_edit' : 'roles_power_definition_view'),
  )
  return line(t('roles_powers_heading'), [
    ...levels,
    ...ofKind(rights, 'manage_users').map(() => t('roles_power_manage_users')),
    ...ofKind(rights, 'ai_spend').map(() => t('roles_power_ai_spend')),
  ])
}

/** "Seeing, adding: these tables", the tables with the same actions together. */
function recordLines(
  rights: readonly RightOf<'record'>[],
  { t, names, roles }: Wording,
): readonly EffectLine[] {
  const all = (types: readonly string[]): readonly string[] =>
    types.length === roles.types.length && types.length > 1
      ? [t('roles_all_tables', { n: types.length })]
      : inOrder(types, roles.types).map(names.type)
  const open = Map.groupBy(
    rights.filter(({ module }) => module),
    ({ type }) => type,
  )
  const groups = Map.groupBy([...open.keys()], (type) =>
    (open.get(type) ?? []).map(({ action }) => t(ACTION_KEY[action])).join(t('list_separator')),
  )
  const closed = rights.filter(({ module, type }) => !module && !open.has(type))
  const linked = closed.filter(({ action }) => action === 'read').map(({ type }) => type)
  const idle = closed.filter(({ type }) => !linked.includes(type)).map(({ type }) => type)
  return [
    ...[...groups].flatMap(([term, types]) => line(term, all(types))),
    ...line(t('roles_right_linked'), all(linked)),
    ...line(t('roles_right_idle'), all([...new Set(idle)])),
  ]
}

/**
 * Being in the own list of a field is said by the field itself, apart from one nobody writes by hand:
 * its list says who uploads the value (decision 0034 §5), and nothing else on the page does.
 */
function uploadLines(lists: readonly RightOf<'list'>[], wording: Wording): readonly EffectLine[] {
  const { t, roles } = wording
  const uploaded = lists
    .filter(({ list }) => list === 'edit')
    .map(({ at }) => fieldOfList(at))
    .filter(({ type, path }) =>
      roles.types
        .find(({ id }) => id === type)
        ?.fields.flatMap((field) => [field, ...field.parts])
        .some((field) => field.path === path && field.writers === 'platform'),
    )
  return fieldLines(byType(uploaded), (type) => t('roles_right_field_uploaded', { type }), wording)
}

const SEEING: readonly string[] = ['read', 'export']

function fieldRightLines(rights: readonly RoleRight[], wording: Wording): readonly EffectLine[] {
  const { t, names } = wording
  const fields = ofKind(rights, 'field')
  const seen = byType(fields.filter(({ action }) => SEEING.includes(action)))
  // Whoever does not see a field does not write it either: said once.
  const written = byType(
    fields.filter(({ action, type, path }) => !SEEING.includes(action) && !has(seen, type, path)),
  )
  const later = ofKind(rights, 'later_fields').filter(
    ({ type, within }) =>
      within === null || !(has(seen, type, within) || has(written, type, within)),
  )
  const lists = ofKind(rights, 'list')
  return [
    ...fieldLines(seen, (type) => t('roles_right_field_seen', { type }), wording),
    ...fieldLines(written, (type) => t('roles_right_field_written', { type }), wording),
    ...uploadLines(lists, wording),
    ...line(
      t('roles_right_later_fields'),
      later.map(({ type }) => names.type(type)),
    ),
    ...dutyLines(
      lists.flatMap(({ list, labels }) => (list === 'edit' ? [] : [{ kind: list, labels }])),
      wording,
    ),
  ]
}

export function rightLines(rights: readonly RoleRight[], wording: Wording): readonly EffectLine[] {
  const { t, names, roles } = wording
  const modules = ofKind(rights, 'module').map(({ module }) => module)
  const every = modules.length === roles.modules.length && modules.length > 1
  return [
    ...powerLines(rights, wording),
    ...line(
      t('roles_right_modules'),
      every
        ? [t('roles_all_modules', { n: modules.length })]
        : inOrder(modules, roles.modules).map(names.module),
    ),
    ...recordLines(ofKind(rights, 'record'), wording),
    ...fieldRightLines(rights, wording),
  ]
}
