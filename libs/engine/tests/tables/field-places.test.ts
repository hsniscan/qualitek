// Every place that can name a field is known (decision 0031 §9, K22): the schema says where there are any, and each keeps
// the column or is a list it goes from and comes back to.
import { definitionPatch, validateDefinition } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { planArchiveColumn, planRestoreColumn } from '../../src/index.ts'
import { workedOutFrom } from '../../src/tables/removal.ts'
import { BLOCKING_PLACES, CLEANED_PLACES, INNER_PLACES } from '../../src/tables/field-places.ts'
import { change } from '../support.ts'
import { named } from '../view-fixture.ts'
import { CLEANED_CASES, PAST_A_LINK, PLACE_CASES } from './place-cases.ts'
import { MARKED } from './place-cases-rules.ts'
import { MARK, withMark } from './place-parts.ts'
import { schemaPlaces } from './schema-places.ts'

const every = (at: string, ...parts: string[]): string[] => parts.map((part) => `${at}/${part}`)
const VIEW_TYPES = ['dashboard', 'detail', 'form', 'grid', 'matrix', 'plan', 'queue', 'scene']

/** By what stands there. A new place of the schema that names no field of a record type is written here, by hand. */
const NO_FIELDS: Readonly<Record<string, readonly string[]>> = {
  'ids of record types': [
    ...['condition/related', 'data_sources/*/record_type', 'field/to', 'imports/*/record_type'],
    ...['metrics/*/record_type', 'project/groupings/*/record_type', 'record_types/*/parent'],
    ...every('record_types', '{keys}'),
    ...every('roles/*', 'hidden_fields/{keys}', 'readonly_fields/{keys}', 'visible_fields/{keys}'),
    ...every('roles/*', 'records/{keys}'),
    ...every('rules/*', 'record_type', 'lookup/table', 'do/*/assign', 'do/*/create'),
    ...every('rules/*/do/*', 'candidates/record_type', 'task/record_type'),
    ...['scene/layers/*/target', 'scene/sources/*/objects/*/record_type'],
    ...['schedules/*/do/archive_to', 'templates/*/record_type', 'workflows/*/record_type'],
    ...every('views:detail/*', 'record_type'),
    ...['form', 'grid', 'matrix', 'plan'].map((type) => `views:${type}/*/record_type`),
    'workflows/*/steps/*/operation/output',
  ],
  'ids of roles': [
    ...every('field', 'editable_by/*', 'replace_by/*', 'roles/*'),
    ...['imports/*/approval_roles/*', 'project/lists/*/roles/*', 'recipients/*', 'roles/{keys}'],
    ...every('workflows/*', 'revoke_roles/*', 'submit_roles/*', 'transitions/*/roles/*'),
    ...every('workflows/*/states/*', 'approve_roles/*', 'submit_roles/*'),
    ...every('workflows/*/steps/*', 'approve_roles/*', 'submit_roles/*', 'points/{keys}'),
    'workflows/inspection_plans/*/steps/*/points/{keys}',
  ],
  'ids of modules, packages, people and the project': [
    ...['modules/{keys}', 'modules/*/requires/*', 'roles/*/modules/*', 'project/languages/*'],
    ...every('project', 'name', 'lists/{keys}', 'lists/*/emails/*', 'parties/*/id'),
    ...every('project/packages', '{keys}', '*/requires/{keys}', '*/requires/*'),
  ],
  'ids of options, their lists and settings': [
    ...['field/only_for/*', 'field/options', 'field/rows/over', 'workflows/*/held_by/options'],
    ...every('option_lists', '{keys}', '*/items/*/id', '*/items/*/color'),
    ...every('project/settings', '{keys}', '*/options', '*/unit', '*/value', '*/value/*'),
    ...['record_types/*/field_groups/*/repeat_over', 'workflows/*/steps/*/reject/reason_list'],
  ],
  'ids of metrics, measures and groupings': [
    ...['expression/metric', 'field/measure', 'field/metric', 'metrics/{keys}'],
    ...every('metrics/*', 'measure', 'ratio/num/measure', 'ratio/den/measure'),
    ...every('metrics/*/variants/*', 'measure', 'ratio/num/measure', 'ratio/den/measure'),
    ...['record_types/*/measures/{keys}', 'schedules/*/do/inputs/*', 'views:detail/*/cards/*'],
    ...['views:dashboard/*/parts/*/metric', 'views:matrix/*/cell/metric'],
    ...every('project/groupings', '{keys}', '*/groups/*/id'),
  ],
  'ids of views, imports, templates, rules, layers': [
    ...['modules/*/menu/*', 'imports/{keys}', 'templates/{keys}', 'rules/*/id', 'rules/*/library'],
    'imports/*/then/import',
    ...every('views:grid/*', 'actions/*', 'imports/*', 'export/*'),
    ...every('views:scene/*', 'layers/*', 'default_layer'),
    ...every('scene', 'layers/*/id', 'sources/*/id', 'sources/*/objects/{keys}'),
    ...every('schedules/*', 'id', 'do/analysis', 'do/rule', 'do/send/template'),
    ...['templates/*/parts/*/template', 'workflows/*/steps/*/form', 'data_sources/*/id'],
  ],
  'ids of workflows, steps and states': [
    ...['imports/*/submit_step/step', 'imports/*/submit_step/workflow', 'workflows/{keys}'],
    ...['schedules/*/do/notify/queue', 'views:matrix/*/workflow'],
    ...every('views:queue/*', 'step', 'workflow'),
    ...every('workflows/*', 'guards/*/to', 'states/*', 'states/*/id', 'states/*/color'),
    ...every('workflows/*', 'transitions/*/from', 'transitions/*/to'),
    ...every('workflows/*/steps/*', 'id', 'operation/name', 'reject/to', 'requires/*'),
    ...every('workflows/inspection_plans/*', 'id', 'workflow', 'steps/{keys}'),
    // made by the engine: a field of the type may not be called so (engine_state_field_declared)
    ...every('workflows/*', 'state_field', 'held_by/field'),
  ],
  'the field itself, groups and the parts of one field': [
    ...every('record_types/*', 'fields/{keys}', 'archived_fields/{keys}', 'field_groups/{keys}'),
    'record_types/*/field_groups/*/fields/{keys}',
    ...every('field', 'columns/{keys}', 'through/{keys}', 'summary/{keys}', 'tolerance/column'),
    ...every('views:grid/*/columns/*', 'group', 'summary/*'),
    'views:form/*/reads_as/values/*/group',
  ],
  'what the archive keeps of a day that is over': [
    ...every('record_types/*/archived_fields/*/places/*', 'at/*', 'entry', 'before', 'after'),
    ...every('record_types/*/archived_fields/*', 'places/*/key', 'roles/{keys}'),
  ],
  // a name the table has no column for is no error there and says nothing (decision 0031, 6b-6): the name of a column that
  // is taken away stays, and is its place again when it comes back
  'how a table is arranged for everybody': [
    ...every('views:grid/*/layout', 'id', 'order/*', 'hidden/*'),
  ],
  // the same of a card (decision 0032, 7c): what a box names is no field when nothing is called so
  'how a card is arranged for everybody': [
    ...every('record_types/*/card_layout', 'hidden/*', 'tabs/*/id', 'tabs/*/boxes/*/id'),
    'record_types/*/card_layout/tabs/*/boxes/*/fields/*',
  ],
  'values and texts': [
    ...every('field', 'accept/*', 'default', 'pattern', 'type', 'unit'),
    ...['imports/*/columns/{keys}', 'metrics/*/unit', 'scene/ground/image'],
    ...every('scene/layers/*', 'palette', 'scale/*/color'),
    ...every('schedules/*', 'at', 'every'),
    ...every('templates/*', 'bindings/{keys}', 'file', 'tables/*/anchor'),
    ...['views:dashboard/*/parts/*/period', 'views:plan/*/image'],
    ...every('views:form/*/reads_as/parts/*', 'empty/*', 'empty/{keys}', 'texts/*/{keys}'),
    'views:form/*/reads_as/values/*/texts/*/{keys}',
    ...VIEW_TYPES.flatMap((type) =>
      every(`views:${type}/*`, 'type', 'description/*', 'description/{keys}'),
    ),
  ],
  'refused by the schema or the validator, whatever is written there': [
    'metrics/*/variants/*/formula',
    ...VIEW_TYPES.filter((type) => type !== 'grid').map(
      (type) => `views:${type}/*/extensions/*/filters/*`,
    ),
    ...['dashboard', 'queue', 'scene'].map((type) => `views:${type}/*/extensions/*/fields/*`),
  ],
}
/** Only a place where a part begins that the schema offers in several forms. */
const FORMS = ['metrics/*/ratio', 'metrics/*/variants/*/ratio']

const blocking = Object.entries(BLOCKING_PLACES).flatMap(([kind, all]) =>
  all.map((at) => [at, kind] as const),
)
const joints = { view: 'joints', field: MARK }
const placesOf = (definition: JsonObject): unknown => {
  const plan = planArchiveColumn(definition, joints)
  if (plan.ok || plan.code !== 'column_not_removable') throw new Error(JSON.stringify(plan))
  return plan.places
}

describe('the places that name a field', () => {
  it('are those of the schema, each known once', () => {
    const known = [
      ...[...blocking.map(([at]) => at), ...CLEANED_PLACES, ...INNER_PLACES],
      ...[...Object.values(NO_FIELDS).flat(), ...FORMS],
    ]
    expect(known.toSorted()).toEqual(schemaPlaces)
  })

  it('are all tried below', () => {
    const tried = new Set(PLACE_CASES.map(({ at }) => at))
    expect([...blocking.map(([at]) => at), ...INNER_PLACES].filter((at) => !tried.has(at))).toEqual(
      [],
    )
    expect(CLEANED_CASES.map(({ at }) => at)).toEqual(CLEANED_PLACES)
  })
})

describe('a place that keeps the column', () => {
  it.each(PLACE_CASES.map((one) => [`${one.at} (${one.where})`, one] as const))(
    '%s',
    (_name, { at, kind, where, field, ops }) => {
      const definition = withMark(field, ...ops)
      expect(validateDefinition(definition)).toEqual([])
      expect(placesOf(definition)).toContainEqual(expect.objectContaining({ kind, where }))
      expect(blocking.find(([one]) => one === at)?.[1] ?? kind).toBe(kind)
    },
  )

  it('the filter of a dashboard keeps it also when the records of another part have a field of the same id', () => {
    const jobs = { module: 'jobs', label: { tr: 'made up', en: 'made up' } }
    const counted = (type: string): object => ({ ...jobs, record_type: type, count: '*' })
    const parts = ['one', 'two'].map((metric) => ({ kind: 'number', metric }))
    const definition = withMark(
      { type: 'text' },
      {
        at: ['record_types', 'hand', 'fields', MARK],
        set: { type: 'text', label: { tr: 'Mark', en: 'Mark' } },
      },
      { at: ['metrics', 'one'], set: counted('hand') },
      { at: ['metrics', 'two'], set: counted('joint') },
      { at: ['views', 'made'], set: { ...jobs, type: 'dashboard', filters: [MARK], parts } },
    )
    expect(validateDefinition(definition)).toEqual([])
    expect(placesOf(definition)).toEqual([{ kind: 'metric', where: 'views.made.filters' }])
    // of the hands alone it is another field
    const others = change(definition, { at: ['views', 'made', 'parts'], set: parts.slice(0, 1) })
    expect(planArchiveColumn(others, joints).ok).toBe(true)
  })

  it('every field worked out from it is known, however deep it is read: the rights go by that', () => {
    const other = (formula: object): object => ({
      ...{ type: 'computed', label: { tr: 'Other', en: 'Other' }, formula },
    })
    const definition = withMark(
      { type: 'text' },
      {
        at: ['record_types', 'joint', 'fields', 'other'],
        set: other({ op: 'add', args: ['size', MARKED] }),
      },
      {
        at: ['record_types', 'joint', 'fields', 'further'],
        set: other({ op: 'mul', args: ['other', 2] }),
      },
    )
    expect(workedOutFrom(definition, { type: 'joint', field: MARK })).toEqual([
      { kind: 'rule', where: 'record_types.joint.fields.further' },
      { kind: 'rule', where: 'record_types.joint.fields.other' },
    ])
    expect(workedOutFrom(definition, { type: 'hand', field: MARK })).toEqual([])
    // of those that use it, only the one that names it is said
    expect(placesOf(definition)).toEqual([
      {
        kind: 'rule',
        where: 'record_types.joint.fields.other.formula.args[1].cases[0].when.field',
      },
    ])
  })

  it('a use nobody else saw keeps the column where the rights of the roles go by it', () => {
    // the validator does not look into the formula of a metric, and the value it is compared with is read by nobody
    const cases = [
      { when: { field: 'joint_no', is: `this.${MARK}` }, value: 1 },
      { otherwise: true, value: 0 },
    ]
    const label = named('made up')
    const definition = withMark(
      { type: 'text' },
      {
        at: ['metrics', 'made'],
        set: {
          module: 'jobs',
          label,
          record_type: 'joint',
          group_by: ['hands'],
          formula: { cases },
        },
      },
      {
        at: ['record_types', 'hand', 'fields', 'roll'],
        set: { type: 'rollup', label, metric: 'made', by: 'joint.hands' },
      },
    )
    expect(validateDefinition(definition)).toEqual([])
    // gone, it would leave the total open to a role it is closed to today
    expect(placesOf(definition)).toEqual([{ kind: 'rule', where: 'record_types.hand.fields.roll' }])
  })

  it('a value that begins like a reference is no place: a default names no field', () => {
    const other = { type: 'text', label: { tr: 'Other', en: 'Other' }, default: `this.${MARK}` }
    const definition = withMark(
      { type: 'text' },
      { at: ['record_types', 'joint', 'fields', 'other'], set: other },
    )
    expect(validateDefinition(definition)).toEqual([])
    expect(planArchiveColumn(definition, joints).ok).toBe(true)
  })
})

describe('a list the column goes from', () => {
  const comesBack = (definition: JsonObject): void => {
    expect(validateDefinition(definition)).toEqual([])
    const gone = planArchiveColumn(definition, joints)
    if (!gone.ok) throw new Error(JSON.stringify(gone))
    const { record_types: types, ...rest } = gone.definition
    expect(JSON.stringify(rest)).not.toMatch(/\bmark\b/u)
    expect(types).toMatchObject({ joint: { archived_fields: { [MARK]: {} } } })
    const back = planRestoreColumn(gone.definition, joints)
    if (!back.ok) throw new Error(JSON.stringify(back))
    expect(definitionPatch(definition, back.definition, { order: 'any' }).ops).toEqual([])
  }
  it.each(CLEANED_CASES.map((one) => [one.at, one] as const))('%s', (_at, { field, ops }) => {
    comesBack(withMark(field, ...ops))
  })
  it('that names it twice', () => {
    const filters = [MARK, 'zone', MARK]
    comesBack(withMark({ type: 'text' }, { at: ['views', 'joints', 'filters'], set: filters }))
  })
  it('past a link, in the table of other records', () => {
    comesBack(withMark({ type: 'text' }, ...PAST_A_LINK))
  })
})
