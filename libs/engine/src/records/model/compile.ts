/**
 * compileRecords: everything about the record types of a definition version that does not depend on a request (decision
 * 0019 §0). Run once per version and kept by the caller beside compileAccess; nothing in the result can be changed.
 */
import { accessModel } from '@qualitek/definition'
import type { AccessModel, AccessRecordType, JsonObject, JsonValue } from '@qualitek/definition'
import { entries, get, keys, obj, strings } from '@qualitek/definition/json'
import { compileField, compilePart, defsOf, optionsOf } from './compile-field.ts'
import type { FieldContext, FieldProblem } from './compile-field.ts'
import { compileDoubts } from './doubts.ts'
import { compileFills } from './compile-fills.ts'
import { compileKeys } from './compile-key.ts'
import type { Condition } from './condition.ts'
import { deepClosed, frozenMap } from './frozen.ts'
import { conditionReader, pathTypes } from './read-as.ts'
import type {
  CompiledRecords,
  GroupField,
  NotReady,
  PartFields,
  RecordField,
  RecordModel,
  RecordProblem,
} from './types.ts'

interface TypeSource {
  readonly id: string
  readonly def: JsonValue | undefined
  readonly access: AccessRecordType
}

interface FieldsRead {
  readonly fields: ReadonlyMap<string, RecordField>
  readonly problems: readonly FieldProblem[]
}

interface TypeContext extends FieldContext {
  /** `asOf` for a condition that stands in this group. */
  readonly asOfIn: (group: string) => FieldContext['asOf']
}

/** The fields each item of a group has: `only_for` leaves some out. */
function groupField(
  ctx: TypeContext,
  { access, def }: TypeSource,
  group: string,
): { readonly field: GroupField; readonly problems: readonly FieldProblem[] } {
  const own = access.fields.get(group)
  const defs = defsOf(get(get(def, 'field_groups'), group), 'fields')
  const within = { ...ctx, asOf: ctx.asOfIn(group), siblings: new Set(Object.keys(defs)) }
  const parts = [...(own?.inner ?? [])].map(([name, part]) => {
    const onlyFor = strings(get(defs[name], 'only_for'))
    return { name, onlyFor, ...compilePart(within, part, defs[name]) }
  })
  const fieldsOf = (item: string): PartFields =>
    frozenMap(
      parts
        .filter(({ onlyFor }) => onlyFor.length === 0 || onlyFor.includes(item))
        .map(({ name, field }) => [name, field] as const),
    )
  const over = get(get(get(def, 'field_groups'), group), 'repeat_over')
  const list = typeof over === 'string' ? get(ctx.optionLists, over) : undefined
  const items = optionsOf(list).map(
    ([item, active]) => [item, { active, fields: fieldsOf(item) }] as const,
  )
  return {
    field: {
      type: 'group',
      path: group,
      required: false,
      visibleWhen: null,
      items: frozenMap(items),
    },
    problems: parts.flatMap(({ problems }) => problems),
  }
}

function fieldsOf(ctx: TypeContext, source: TypeSource): FieldsRead {
  const defs = defsOf(source.def, 'fields')
  const made = [...source.access.fields].map(([name, access]) => {
    const one =
      access.kind === 'group'
        ? groupField(ctx, source, name)
        : compileField(ctx, access, defs[name])
    return { name, ...one }
  })
  return {
    fields: frozenMap(made.map(({ name, field }) => [name, field] as const)),
    problems: made.flatMap(({ problems }) => problems),
  }
}

const plainOf = (fields: RecordModel['fields']): PartFields =>
  frozenMap(
    [...fields].flatMap(([name, field]) =>
      field.type === 'link' || field.type === 'table' || field.type === 'group'
        ? []
        : [[name, field] as const],
    ),
  )

/** Problems that are told and do not keep anybody from writing. */
export const HARMLESS: readonly NotReady[] = ['default_inactive']

/** Types that cannot be written, and those whose key goes through one of them. */
function notReady(
  problems: readonly RecordProblem[],
  order: readonly string[],
  uses: CompiledRecords['keyUses'],
): ReadonlySet<string> {
  const own = problems.filter(({ reason }) => !HARMLESS.includes(reason)).map(({ type }) => type)
  return order.reduce<ReadonlySet<string>>((closed, target) => {
    const through = closed.has(target) ? (uses.get(target) ?? []) : []
    return new Set([...closed, ...through.map(({ type }) => type)])
  }, new Set(own))
}

/** The own filter of every view (`where`): the list of its rows has it whatever is asked for (decision 0021 §3). */
function viewConditions(
  definition: JsonObject,
  model: AccessModel,
): ReadonlyMap<string, Condition> {
  const conditionOf = conditionReader(definition, model)
  return frozenMap(
    entries(get(definition, 'views')).flatMap(([id, view]): [string, Condition][] => {
      const [type, where] = [get(view, 'record_type'), get(view, 'where')]
      if (typeof type !== 'string' || where === undefined || !model.recordTypes.has(type)) return []
      return [[id, conditionOf(type, where)]]
    }),
  )
}

export function compileRecords(
  source: JsonObject,
  model: AccessModel = accessModel(source),
): CompiledRecords {
  const definition = structuredClone(source)
  const types: readonly TypeSource[] = [...model.recordTypes].map(([id, access]) => ({
    id,
    access,
    def: get(get(definition, 'record_types'), id),
  }))
  const shared = {
    settings: obj(get(get(definition, 'project'), 'settings')),
    optionLists: obj(get(definition, 'option_lists')),
    typeIds: new Set(keys(get(definition, 'record_types'))),
    siblings: null,
    inContainer: false,
  }
  const asOf = pathTypes(definition, model)
  const read = types.map((type) => {
    const own = { asOf: asOf(type.id, null), asOfIn: (group: string) => asOf(type.id, group) }
    return { ...type, ...fieldsOf({ ...shared, ...own, key: type.access.key }, type) }
  })
  const compiled = compileKeys(
    new Map(read.map(({ id, access, fields }) => [id, { id, keyFields: access.key, fields }])),
  )
  const problems: readonly RecordProblem[] = [
    ...read.flatMap(({ id, problems: own }) => own.map((problem) => ({ type: id, ...problem }))),
    ...compiled.problems,
  ]
  const closed = notReady(problems, compiled.order, compiled.uses)
  const models = read.map(({ id, access, def, fields }): readonly [string, RecordModel] => [
    id,
    {
      id,
      fields,
      plain: plainOf(fields),
      key: compiled.parts.get(id) ?? [],
      keyHistory: get(def, 'key_history') === true,
      partyField: access.partyField ?? null,
      ready: !closed.has(id),
    },
  ])
  return deepClosed({
    ...compileFills(definition, model, frozenMap(models)),
    keyOrder: compiled.order,
    keyUses: compiled.uses,
    views: viewConditions(definition, model),
    doubts: compileDoubts(definition, model, new Map(models)),
    problems,
  })
}
