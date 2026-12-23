import type { RecordAction } from '../api/role-parts.ts'
import type { BUILT_IN_FIELDS, ProjectRoles } from '../api/roles-client.ts'
import type { Locale, MessageKey, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import type { Field, FieldPart } from './grants.ts'

// The words for what the definition calls by an id. An id is never shown: what has no name says so.

type Label = Readonly<Record<string, string>>

/** A language by its name in the reader's own ("İngilizce"). */
export const languageName = (language: string, locale: Locale): string =>
  new Intl.DisplayNames([locale], { type: 'language' }).of(language) ?? language

export const ACTION_KEY: Readonly<Record<RecordAction, MessageKey>> = {
  read: 'roles_action_read',
  create: 'roles_action_create',
  update: 'roles_action_update',
  delete: 'roles_action_delete',
  export: 'roles_action_export',
  import: 'roles_action_import',
  assign: 'roles_action_assign',
}

const BUILT_IN_KEY: Readonly<Record<(typeof BUILT_IN_FIELDS)[number], MessageKey>> = {
  created_at: 'roles_field_created_at',
  created_by: 'roles_field_created_by',
  updated_at: 'roles_field_updated_at',
  updated_by: 'roles_field_updated_by',
  parent: 'roles_field_parent',
  state: 'roles_field_state',
  holder: 'roles_field_holder',
  submitted_by: 'roles_field_submitted_by',
  submitted_at: 'roles_field_submitted_at',
  approved_by: 'roles_field_approved_by',
  approved_at: 'roles_field_approved_at',
}

export interface RoleNames {
  readonly role: (id: string | null) => string
  readonly module: (id: string) => string
  readonly type: (id: string) => string
  /** A field by its own name; one inside a group after the name of the group. */
  readonly field: (type: string, path: string) => string
  readonly fieldPart: (field: FieldPart) => string
  /** The way to a place in the definition, from the outside in. */
  readonly place: (labels: readonly Label[]) => string
  readonly text: (label: Label | null) => string
}

export function roleNames(
  { modules, types, roles }: Pick<ProjectRoles, 'modules' | 'types' | 'roles'>,
  t: Translate,
  locale: Locale,
): RoleNames {
  const unnamed = t('roles_unnamed')
  const text = (label: Label | null): string =>
    label === null ? unnamed : labelText(label, locale, unnamed)
  const byId = (
    list: readonly { readonly id: string; readonly label: Label | null }[],
  ): ReadonlyMap<string, string> => new Map(list.map(({ id, label }) => [id, text(label)]))
  const [moduleNames, typeNames, roleLabels] = [byId(modules), byId(types), byId(roles)]
  const fieldPart = ({ builtIn, label }: FieldPart): string =>
    builtIn === null
      ? text(label)
      : t(BUILT_IN_KEY[builtIn], { of: label === null ? '' : text(label) })
  const field = (type: string, path: string): string => {
    const [head = path] = path.split('.')
    const own = types.find(({ id }) => id === type)?.fields.find((one) => one.path === head)
    if (own === undefined) return unnamed
    if (path === head) return fieldPart(own)
    const part = own.parts.find((one) => one.path === path)
    return t('roles_inside', {
      outer: fieldPart(own),
      inner: part === undefined ? unnamed : fieldPart(part),
    })
  }
  return {
    role: (id) => (id === null ? undefined : roleLabels.get(id)) ?? unnamed,
    module: (id) => moduleNames.get(id) ?? unnamed,
    type: (id) => typeNames.get(id) ?? unnamed,
    field,
    fieldPart,
    place: (labels) =>
      labels.length === 0
        ? unnamed
        : labels.map(text).reduce((outer, inner) => t('roles_inside', { outer, inner })),
    text,
  }
}

/** Nobody writes it: the field itself, or everything inside the group. */
export const isFilledIn = ({ writers, parts }: Field | FieldPart): boolean =>
  writers === 'platform' ||
  (parts.length > 0 && (parts as readonly FieldPart[]).every((one) => one.writers === 'platform'))

/**
 * Roles, tables and fields by name, as people look for them: the database keeps no order of its own.
 * Modules have one, given by the project. What the program fills in stands after the rest.
 */
export function arranged(
  { roles, types, ...rest }: ProjectRoles,
  names: RoleNames,
  locale: Locale,
): ProjectRoles {
  const { compare } = new Intl.Collator(locale, { numeric: true })
  const byName = <F extends Field | FieldPart>(fields: readonly F[]): F[] =>
    fields.toSorted(
      (a, b) =>
        Number(isFilledIn(a)) - Number(isFilledIn(b)) ||
        compare(names.fieldPart(a), names.fieldPart(b)),
    )
  return {
    ...rest,
    roles: roles.toSorted((a, b) => compare(names.role(a.id), names.role(b.id))),
    types: types
      .toSorted((a, b) => compare(names.type(a.id), names.type(b.id)))
      .map((type) => ({
        ...type,
        fields: byName(type.fields).map((field) => ({ ...field, parts: byName(field.parts) })),
      })),
  }
}
