/**
 * One made-up definition for each place that can name an option (option-places.ts): the option `green` of the list `hues`,
 * which the field `mark` of the joints takes. `where` is written by hand: what is said when somebody wants to close it.
 */
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import type { RemovalKind } from '../../src/tables/field-places.ts'
import { named } from '../view-fixture.ts'
import {
  count,
  doing,
  fieldOf,
  FIELDS,
  JOINT,
  label,
  layer,
  MARK,
  metric,
  put,
  QUEUED,
  rule,
  STATES,
  template,
  type,
  VIEW,
  withMark,
} from './place-parts.ts'
import type { Path } from './place-parts.ts'

export const LIST = 'hues'
export const OPTION = 'green'
const HUE = { type: 'choice', options: LIST }
const HUES = { ...HUE, many: true }

const list = (id: string, ...items: string[]): FixtureOp =>
  put(['option_lists', id], {
    ...{ module: 'jobs', label: named(id) },
    items: items.map((one, i) => ({ id: one, label: named(`${id} ${one}`), order: i + 1 })),
  })

/** `hues` for the mark, and `shades`, which has options of the same ids. */
export const withHues = (field: object, ...ops: readonly FixtureOp[]): JsonObject =>
  withMark(field, list(LIST, 'red', OPTION, 'blue'), list('shades', OPTION, 'blue'), ...ops)

export interface OptionCase {
  readonly at: string
  readonly kind: RemovalKind
  readonly where: string
  readonly field: object
  readonly ops: readonly FixtureOp[]
  readonly part?: 'archived'
}

const setting = (id: string, set: object): FixtureOp =>
  put(['project', 'settings', id], { label, module: 'jobs', ...set })
/** A text of its own list or of none, which happens to be the option when it is compared with the mark. */
const TINT = setting('tint', { type: 'text', value: OPTION })
const TINTS = setting('tints', { type: 'text_list', value: ['red', OPTION] })

const filter = (where: object): FixtureOp => put([...VIEW, 'saved_filters'], [{ label, where }])
const FILTER = 'views.joints.saved_filters[0]'

const compared = (
  operator: string,
  value: unknown,
  { field = HUE, ops = [] }: { field?: object; ops?: readonly FixtureOp[] } = {},
): OptionCase => ({
  ...{ at: 'condition/{operator}', kind: 'rule', where: `rules.made.when.${operator}`, field },
  ops: [...ops, doing({ set: 'remarks', to: 'x' }, { when: { field: MARK, [operator]: value } })],
})
const other = (def: object, name = 'other'): FixtureOp =>
  put([...FIELDS, name], { label: named('Other'), ...def })
const chosen = (value: unknown): object => ({
  cases: [
    { when: { field: 'size', gt: 1 }, value },
    { otherwise: true, value: 'red' },
  ],
})
const worked = (formula: unknown): object => ({ type: 'computed', options: LIST, formula })

const CONDITIONS: readonly OptionCase[] = [
  compared('is', OPTION),
  compared('is_not', OPTION),
  compared('in', ['red', OPTION]),
  compared('contains', OPTION, { field: HUES }),
  compared('shares', ['red', OPTION], { field: HUES }),
  compared('is', 'settings.tint', { ops: [TINT] }),
  compared('in', 'settings.tints', { ops: [TINTS] }),
  compared('contains', 'settings.tint', { field: HUES, ops: [TINT] }),
  // every kind of place a condition stands in
  {
    ...{ at: 'condition/{operator}', kind: 'rule', field: HUE, where: 'rules.made.check.not.is' },
    ops: [rule({ check: { not: { field: MARK, is: OPTION } }, else: 'block', message: label })],
  },
  {
    ...{ at: 'condition/{operator}', kind: 'screen', field: HUE },
    ...{
      where: `${FILTER}.any[1].is`,
      ops: [
        filter({
          any: [
            { field: 'size', gt: 1 },
            { field: MARK, is: OPTION },
          ],
        }),
      ],
    },
  },
  {
    ...{ at: 'condition/{operator}', kind: 'metric', field: HUE, where: 'metrics.made.where.is' },
    ops: [metric({ ...count, where: { field: MARK, is: OPTION } })],
  },
  {
    ...{ at: 'condition/{operator}', kind: 'report', field: HUE },
    ...{
      where: 'templates.made.where.is',
      ops: [template({ where: { field: MARK, is: OPTION } })],
    },
  },
  {
    ...{ at: 'condition/{operator}', kind: 'rule', field: HUE },
    where: 'workflows.made_flow.guards[0].when.is',
    ops: [
      put(['workflows', 'made_flow'], {
        ...STATES,
        guards: [
          { to: 'closed', when: { field: MARK, is: OPTION }, else: 'block', message: label },
        ],
      }),
    ],
  },
  {
    ...{ at: 'condition/{operator}', kind: 'rule', field: HUE },
    where: 'workflows.inspection_plans[0].when.is',
    ops: [
      QUEUED,
      put(
        ['workflows', 'inspection_plans'],
        [
          {
            id: 'made',
            module: 'jobs',
            workflow: 'made_flow',
            when: { field: MARK, is: OPTION },
            steps: {},
          },
        ],
      ),
    ],
  },
  // in the formula of a metric, whose conditions are about the records it counts
  {
    ...{ at: 'condition/{operator}', kind: 'metric', field: HUE },
    where: 'metrics.worked.formula.cases[0].when.is',
    ops: [
      put(['metrics', 'worked'], {
        ...{ label, module: 'jobs', record_type: 'joint' },
        formula: {
          cases: [
            { when: { field: MARK, is: OPTION }, value: 2 },
            { otherwise: true, value: 1 },
          ],
        },
      }),
    ],
  },
  {
    ...{ at: 'condition/{operator}', kind: 'rule', field: HUE },
    where: 'project.groupings.made.groups[0].when.is',
    ops: [
      put(['project', 'groupings', 'made'], {
        ...{ label, module: 'jobs', record_type: 'joint' },
        groups: [
          { id: 'one', label, when: { field: MARK, is: OPTION } },
          { id: 'rest', label, otherwise: true },
        ],
      }),
    ],
  },
  {
    ...{ at: 'condition/{operator}', kind: 'rule', field: HUE },
    where: 'record_types.joint.fields.other.visible_when.is',
    ops: [other({ type: 'text', visible_when: { field: MARK, is: OPTION } })],
  },
  // beside each other in a group, where a name is that of the group
  {
    ...{ at: 'condition/{operator}', kind: 'rule', field: HUE },
    where: 'record_types.joint.field_groups.sides.fields.heat.visible_when.contains',
    ops: [
      put([...JOINT, 'field_groups', 'sides', 'fields', 'tone'], fieldOf('choice', HUES)),
      put([...JOINT, 'field_groups', 'sides', 'fields', 'heat', 'visible_when'], {
        ...{ field: 'tone', contains: OPTION },
      }),
    ],
  },
  // of what is worked out
  {
    ...{ at: 'condition/{operator}', kind: 'screen', field: HUE, where: `${FILTER}.is` },
    ops: [other(worked(chosen('blue'))), filter({ field: 'other', is: OPTION })],
  },
]

const DEFAULTS: readonly OptionCase[] = (
  [
    ['record_types.joint.fields.mark', { ...HUE, default: OPTION }, []],
    [
      'record_types.joint.field_groups.sides.fields.tone',
      HUE,
      [
        put(
          [...JOINT, 'field_groups', 'sides', 'fields', 'tone'],
          fieldOf('choice', { ...HUE, default: OPTION }),
        ),
      ],
    ],
    [
      'record_types.joint.fields.other.through.tone',
      HUE,
      [
        other({
          ...{ type: 'link', to: 'hand', many: true, max: 2 },
          through: { tone: fieldOf('choice', { ...HUE, default: OPTION }) },
        }),
      ],
    ],
    [
      'record_types.joint.fields.other.columns.tone',
      HUE,
      [
        other({
          ...{ type: 'table', rows: 'free' },
          columns: { tone: fieldOf('choice', { ...HUE, default: OPTION }) },
        }),
      ],
    ],
  ] as const
).map(([where, field, ops]) => ({ at: 'field/default', kind: 'rule', where, field, ops }))

const written = (
  at: string,
  where: string,
  action: object,
  ops: readonly FixtureOp[] = [],
): OptionCase => ({
  ...{ at: `rules/*/do/*/${at}`, kind: 'rule', where: `rules.made.do[0].${where}`, field: HUE },
  ops: [...ops, doing(action)],
})

const scaled = (step: object, ops: readonly FixtureOp[] = []): OptionCase => ({
  ...{ at: 'scene/layers/*/scale/*/{operator}', kind: 'screen', where: 'scene.layers.made.scale' },
  ...{
    field: HUE,
    ops: [...ops, layer({ color_by: MARK, scale: [{ color: '#000000', ...step }] })],
  },
})
const FORMULA = 'record_types.joint.fields.other.formula'

export const OPTION_CASES: readonly OptionCase[] = [
  ...CONDITIONS,
  ...DEFAULTS,
  {
    ...{ at: 'field/default', kind: 'rule', field: HUE, part: 'archived' },
    where: 'record_types.joint.archived_fields.gone',
    ops: [
      put([...JOINT, 'archived_fields'], {
        gone: {
          field: fieldOf('choice', { ...HUE, default: OPTION }),
          ...{ places: [], roles: {} },
        },
      }),
    ],
  },
  ...[chosen(OPTION), chosen(chosen(OPTION))].map((formula): OptionCase => ({
    ...{ at: 'expression/cases/*/value', kind: 'rule', where: FORMULA, field: HUE },
    ops: [other(worked(formula))],
  })),
  {
    ...{ at: 'project/settings/*/value', kind: 'rule', field: HUE },
    ...{ where: 'project.settings.hue', ops: [setting('hue', { ...HUE, value: OPTION })] },
  },
  { ...compared('in', 'settings.tints', { ops: [TINTS] }), at: 'project/settings/*/value/*' },
  written('to', 'to', { set: MARK, to: OPTION }),
  written('to', 'to', { set: MARK, to: 'settings.tint' }, [TINT]),
  ...[OPTION, 'settings.tint'].flatMap((value) => [
    written('values/*', 'values.mark', { create: 'joint', values: { [MARK]: value } }, [TINT]),
    written(
      'task/values/*',
      'task.values.mark',
      { task: { record_type: 'joint', values: { [MARK]: value } } },
      [TINT],
    ),
  ]),
  scaled({ is: OPTION }),
  scaled({ in: ['red', OPTION] }),
  scaled({ is: 'settings.tint' }, [TINT]),
]

const at = (...path: Path): Path => path
/** The same id somewhere else: an option of another list, a field of the same records. Neither names this one. */
export const TRAPS: readonly FixtureOp[] = [
  other({ type: 'choice', options: 'shades', default: OPTION }),
  other({ type: 'text', label: named('Named alike') }, OPTION),
  type('tag', { fields: { [MARK]: fieldOf('choice', { options: 'shades', default: OPTION }) } }),
  setting('shade', { type: 'choice', options: 'shades', value: OPTION }),
  setting('unused', { type: 'text', value: OPTION }),
  put(at(...VIEW, 'sort'), [OPTION]),
  put(at(...VIEW, 'filters'), [OPTION]),
  put(at(...VIEW, 'saved_filters'), [
    { label, where: { field: 'other', is: OPTION } },
    { label, where: { field: OPTION, is: OPTION } },
  ]),
]
