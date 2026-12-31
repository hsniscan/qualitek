// The parts of a definition a role can be given (decision 0014 §15), with the names the definition has
// for them: the boxes of the "Roles" page. No right is worked out here.
import {
  accessModel,
  type AccessField,
  type JsonObject,
  type JsonValue,
} from '@qualitek/definition'
import { arr, entries, get } from '@qualitek/definition/json'
import type { FieldsByType, RecordAction, RoleOverview } from '@qualitek/engine'
import { fieldNode, labelOf, type Label } from './labels.ts'

/** Fields the platform adds to a record by itself; the page has the words for them. */
export const BUILT_IN = [
  'created_at',
  'created_by',
  'updated_at',
  'updated_by',
  'parent',
  /** The state of the workflow in `label`. */
  'state',
  /** Who holds the record now, in the workflow in `label`. */
  'holder',
  /** Of the step in `label`. */
  'submitted_by',
  'submitted_at',
  'approved_by',
  'approved_at',
] as const
export type BuiltIn = (typeof BUILT_IN)[number]

export interface FieldInfo {
  /** As the field lists of a role name it. */
  readonly path: string
  readonly label: Label | null
  readonly builtIn: BuiltIn | null
  readonly kind: AccessField['kind']
  /**
   * Record type a link points to; null for every other field. A role that does not read it (its module
   * is not needed) has no record to choose there, though the field itself is open.
   */
  readonly to: string | null
  /**
   * `platform`: nobody writes it. `listed`: only the roles in its own list write it, and a box for
   * writing puts the role in that list (editable_fields). `role`: whoever may change the record.
   */
  readonly writers: 'platform' | 'listed' | 'role'
  /** Seen by every role that sees the record: it cannot be hidden. */
  readonly alwaysSeen: boolean
  readonly parts: readonly FieldInfo[]
}

export interface TypeInfo {
  readonly id: string
  readonly label: Label | null
  readonly module: string | null
  readonly actions: readonly RecordAction[]
  readonly fields: readonly FieldInfo[]
}

export interface ModuleInfo {
  readonly id: string
  readonly label: Label | null
}

export interface Catalog {
  readonly modules: readonly ModuleInfo[]
  readonly types: readonly TypeInfo[]
  /** Role -> the fields in whose own list of writers it is, as `editable_fields` of a change names them. */
  readonly editableFields: ReadonlyMap<string, FieldsByType>
}

/** They come with every record a role sees and no list may name them (decision 0014 §5). */
const NEVER_LISTED = ['id', 'version']
const OF_RECORD: readonly BuiltIn[] = [
  'created_at',
  'created_by',
  'updated_at',
  'updated_by',
  'parent',
]
const OF_STEP: readonly BuiltIn[] = ['submitted_by', 'submitted_at', 'approved_by', 'approved_at']

type Named = Pick<FieldInfo, 'label' | 'builtIn'>

/** The fields the workflows add to a record type, by name. */
function workflowFields(definition: JsonObject, type: string): ReadonlyMap<string, Named> {
  const found = entries(get(definition, 'workflows'))
    .map(([, workflow]) => workflow)
    .filter((workflow) => get(workflow, 'record_type') === type)
    .flatMap((workflow): [JsonValue | undefined, Named][] => {
      const label = labelOf(workflow)
      const steps = arr(get(workflow, 'steps')).flatMap((one) =>
        OF_STEP.map((what): [string, Named] => [
          `${get(one, 'id') as string}_${what}`,
          { label: labelOf(one), builtIn: what },
        ]),
      )
      return [
        [get(workflow, 'state_field'), { label, builtIn: 'state' }],
        [get(get(workflow, 'held_by'), 'field'), { label, builtIn: 'holder' }],
        ...steps,
      ]
    })
  return new Map(found.flatMap(([name, n]) => (typeof name === 'string' ? [[name, n]] : [])))
}

const writersOf = ({ engineWritten, editableBy }: AccessField): FieldInfo['writers'] =>
  engineWritten ? 'platform' : editableBy === undefined ? 'role' : 'listed'

function typeFields(
  definition: JsonObject,
  type: string,
  fields: ReadonlyMap<string, AccessField>,
  alwaysSeen: ReadonlySet<string | undefined>,
): readonly FieldInfo[] {
  const added = workflowFields(definition, type)
  const nameOf = (path: string): Named => {
    const label = labelOf(fieldNode(definition, type, path))
    if (label !== null) return { label, builtIn: null }
    const own = OF_RECORD.find((name) => name === path)
    return added.get(path) ?? { label: null, builtIn: own ?? null }
  }
  const infoOf = (field: AccessField): FieldInfo => ({
    path: field.path,
    ...nameOf(field.path),
    kind: field.kind,
    to: field.to ?? null,
    writers: writersOf(field),
    alwaysSeen: alwaysSeen.has(field.path),
    // a part of a part cannot be named on its own
    parts: field.path.includes('.') ? [] : [...field.inner.values()].map(infoOf),
  })
  return [...fields.values()].filter(({ path }) => !NEVER_LISTED.includes(path)).map(infoOf)
}

type Fields = ReadonlyMap<string, AccessField>

/**
 * Every field with its own list of writers, those inside a group, a link or a table included. Also one
 * the platform writes, whose list says who uploads its value (decision 0034 §5): the page has no box for
 * it, but a change of the role takes it out of every list that is not sent back.
 */
const listedFields = (fields: Fields): readonly AccessField[] =>
  [...fields.values()].flatMap((field) => [
    ...(field.editableBy === undefined ? [] : [field]),
    ...(field.path.includes('.') ? [] : listedFields(field.inner)),
  ])

function editableFields(
  definition: JsonObject,
  types: ReadonlyMap<string, { readonly fields: Fields }>,
): ReadonlyMap<string, FieldsByType> {
  const listed = [...types].map(([type, { fields }]) => [type, listedFields(fields)] as const)
  const of = (role: string): FieldsByType =>
    Object.fromEntries(
      listed
        .map(([type, fields]) => {
          const own = fields.filter(({ editableBy = [] }) => editableBy.includes(role))
          return [type, own.map(({ path }) => path)] as const
        })
        .filter(([, paths]) => paths.length > 0),
    )
  return new Map(entries(get(definition, 'roles')).map(([role]) => [role, of(role)]))
}

const orderOf = (module: JsonValue): number => {
  const order = get(module, 'order')
  return typeof order === 'number' ? order : Number.MAX_SAFE_INTEGER
}

/** Modules in the order the definition gives them; the record types in the order of their modules. */
export function catalogOf(definition: JsonObject, actions: RoleOverview['actions']): Catalog {
  const modules = entries(get(definition, 'modules'))
    .toSorted(([a, x], [b, y]) => orderOf(x) - orderOf(y) || (a < b ? -1 : 1))
    .map(([id, module]) => ({ id, label: labelOf(module) }))
  const rank = (module: string | null): number => {
    const at = modules.findIndex(({ id }) => id === module)
    return at === -1 ? modules.length : at
  }
  const { recordTypes } = accessModel(definition)
  const types = [...recordTypes].map(([id, type]): TypeInfo => ({
    id,
    label: labelOf(get(get(definition, 'record_types'), id)),
    module: type.module ?? null,
    actions: actions[id] ?? [],
    fields: typeFields(
      definition,
      id,
      type.fields,
      new Set([...type.key, type.partyField, type.secondField]),
    ),
  }))
  return {
    modules,
    types: types.toSorted((a, b) => rank(a.module) - rank(b.module) || (a.id < b.id ? -1 : 1)),
    editableFields: editableFields(definition, recordTypes),
  }
}
