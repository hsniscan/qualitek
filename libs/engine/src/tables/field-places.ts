/**
 * Every place of a definition that can name a field of a record type (decision 0031, "Yer taraması"): the lists a column is
 * taken out of and put back into, and the places that keep it from being taken away. A test finds the places in the schema:
 * one that is new there fails it until it stands here, or among those the test says are no fields.
 */
import type { JsonObject } from '@qualitek/definition'
import { get, str } from '@qualitek/definition/json'

/**
 *   identity   the number of the record, or whose it is
 *   link       chosen from another table
 *   required   a record cannot be without it
 *   rule       rules, workflows, plans of inspection, measures, groupings, what another field is worked out from
 *   metric     metrics and dashboards
 *   report     templates, schedules, data from outside
 *   screen     the other places of the views, imports, the model
 */
export type RemovalKind = 'identity' | 'link' | 'required' | 'rule' | 'metric' | 'report' | 'screen'

/** As the schema has them: '*' stands for a key or an element, 'views:grid' for the views of that type. */
export const CLEANED_PLACES: readonly string[] = [
  'views:grid/*/columns/*',
  'views:grid/*/filters/*',
  'views:grid/*/extensions/*/fields/*',
  'views:grid/*/extensions/*/filters/*',
  'views:form/*/sections/*/fields/*',
  'views:form/*/extensions/*/fields/*',
  'views:queue/*/columns/*',
  'imports/*/columns/*',
  'roles/*/hidden_fields/*/*',
  'roles/*/readonly_fields/*/*',
  'roles/*/visible_fields/*/*',
]

const calculation = (at: string): readonly string[] => [
  ...['count', 'sum', 'avg', 'count_distinct'].map((key) => `${at}/${key}`),
  ...['num', 'den'].flatMap((part) =>
    ['count', 'sum', 'count_distinct', 'where'].map((key) => `${at}/ratio/${part}/${key}`),
  ),
]

/** Those of one kind stand in the same parts of a definition (partOf), so the part alone tells the kind. */
export const BLOCKING_PLACES: Readonly<Record<RemovalKind, readonly string[]>> = {
  identity: [
    'record_types/*/key/*',
    'record_types/*/party_field',
    'record_types/*/party_access/field',
    'record_types/*/party_access/via/*/link/*',
    'record_types/*/party_access/via/*/party',
    'record_types/*/party_access/via/*/whole/fields/*',
    'record_types/*/party_access/via/*/whole/link/*',
    'record_types/*/party_access/via/*/whole/party',
  ],
  // of the field itself
  link: [],
  required: [],
  rule: [
    'record_types/*/fields/*',
    'record_types/*/field_groups/*/fields/*',
    'record_types/*/archived_fields/*/field',
    'record_types/*/decided_together/*/*',
    'record_types/*/measures/*',
    'workflows/*/guards/*/when',
    'workflows/*/steps/*/repeat/until',
    'workflows/inspection_plans/*/when',
    'rules/*/on/*',
    'rules/*/when',
    'rules/*/lookup/match/*',
    'rules/*/lookup/match/*/field',
    'rules/*/lookup/match/*/in',
    'rules/*/lookup/match/*/from',
    'rules/*/lookup/match/*/to',
    'rules/*/do/*/set',
    'rules/*/do/*/to',
    'rules/*/do/*/row/{keys}',
    'rules/*/do/*/row/*',
    'rules/*/do/*/values/{keys}',
    'rules/*/do/*/values/*',
    'rules/*/do/*/collect',
    'rules/*/do/*/candidates/where',
    'rules/*/do/*/prefer/*',
    'rules/*/do/*/source_field',
    'rules/*/do/*/target_field',
    'rules/*/do/*/task/values/{keys}',
    'rules/*/do/*/task/values/*',
    'rules/*/do/*/notify/to',
    'rules/*/check',
    'rules/*/exception_field',
    'project/groupings/*/groups/*/when',
  ],
  metric: [
    'metrics/*/where',
    'metrics/*/formula',
    'metrics/*/group_by/*',
    'metrics/*/target/notify',
    'metrics/*/variants/*/when',
    ...calculation('metrics/*'),
    ...calculation('metrics/*/variants/*'),
    'views:dashboard/*/filters/*',
    'views:dashboard/*/parts/*/group_by/*',
  ],
  report: [
    'templates/*/where',
    'templates/*/bindings/*',
    'templates/*/tables/*/rows',
    'templates/*/tables/*/columns/*',
    'templates/*/parts/*/files',
    'schedules/*/do/send/to',
    'schedules/*/do/notify/to',
    'data_sources/*/fields/*',
  ],
  screen: [
    'record_types/*/describe/*',
    'views:grid/*/where',
    'views:grid/*/saved_filters/*/where',
    'views:grid/*/sort/*',
    'views:grid/*/frozen/*',
    'views:grid/*/new_row/carry/*',
    'views:grid/*/new_row/carry/*/field',
    'views:grid/*/new_row/carry/*/with/*',
    'views:grid/*/new_row/carry/*/with/*/field',
    'views:grid/*/new_row/carry/*/with/*/from',
    'views:grid/*/new_row/next',
    'views:form/*/reads_as/parts/*/texts/*/*',
    'views:form/*/reads_as/values/*/texts/*/*',
    'views:detail/*/header/*',
    'views:detail/*/sections/*/fields/*',
    'views:detail/*/extensions/*/fields/*',
    'views:matrix/*/extensions/*/fields/*',
    'views:plan/*/extensions/*/fields/*',
    'views:queue/*/editable/*',
    'views:matrix/*/rows',
    'views:matrix/*/columns',
    'views:matrix/*/cell',
    'imports/*/match/*',
    'imports/*/open/*',
    'imports/*/stand_in/{keys}',
    'imports/*/stand_in/*',
    'imports/*/then/link',
    'scene/sources/*/from',
    'scene/sources/*/objects/*/match/*',
    'scene/layers/*/color_by',
    'scene/layers/*/scale/*/{operator}',
    'scene/layers/*/visible_when',
  ],
}

/**
 * Inside a condition, an expression, a field and a list of who is told, wherever one of them stands: of the kind of the
 * place it stands in.
 */
export const INNER_PLACES: readonly string[] = [
  'condition/field',
  'condition/each',
  'condition/{operator}',
  'condition/all/*',
  'condition/any/*',
  'condition/not',
  'condition/where',
  'expression',
  'expression/args/*',
  'expression/cases/*/value',
  'expression/cases/*/when',
  'field/by',
  'field/from',
  'field/field',
  'field/order_by',
  'field/formula',
  'field/visible_when',
  'field/where',
  'field/through/*',
  'field/columns/*',
  'recipients',
]

/** The part of a definition a place is in: of a record type and of the views it says more than the section. */
const partOf = ([section = '', , inner = '']: readonly string[]): string =>
  section === 'record_types' ? `${section}/${inner}` : section

const KIND_OF_PART: ReadonlyMap<string, RemovalKind> = new Map(
  (Object.entries(BLOCKING_PLACES) as [RemovalKind, readonly string[]][]).flatMap(([kind, all]) =>
    all.map((at) => [partOf(at.split('/')), kind] as const),
  ),
)

/** `where`: as the validator says it, 'views.joints.sections[0]'. */
export function kindOf(definition: JsonObject, where: string): RemovalKind {
  const parts = where.split(/[.[]/u)
  const [section = '', id = ''] = parts
  const type = str(get(get(get(definition, 'views'), id), 'type')) ?? ''
  const at = section === 'views' ? [`views:${type}`] : parts
  // what follows from it elsewhere, as in what a role may do with the records
  return KIND_OF_PART.get(partOf(at)) ?? 'rule'
}
