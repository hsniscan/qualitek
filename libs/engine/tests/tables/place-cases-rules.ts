/**
 * The places of the record types, the fields, the conditions, the workflows and the rules that keep a column: one made-up
 * definition each (place-cases.ts).
 */
import type { FixtureOp } from '@qualitek/definition/testing'
import { named } from '../view-fixture.ts'
import {
  count,
  DATE,
  doing,
  fieldOf,
  FIELDS,
  FLAG,
  HAND,
  isSet,
  jobs,
  JOINT,
  label,
  MARK,
  metric,
  NUMBER,
  PARTY,
  PLANS,
  put,
  QUEUED,
  rule,
  STATES,
  template,
  TEXT,
  type,
} from './place-parts.ts'
import type { PlaceCase } from './place-parts.ts'

/** Rows a rule looks up, with every kind of field a criterion asks for. */
const TABLE = type('norm', {
  fields: {
    ...{ zones: fieldOf('choice', { options: 'zones', many: true }), least: fieldOf('number') },
    ...{ most: fieldOf('number'), value: fieldOf('number', { unit: 'in' }), of: fieldOf('text') },
  },
})
const lookup = (match: readonly unknown[], prefer = {}): object => ({
  lookup: { table: 'norm', match, ...prefer },
})
const FROM_ROW = { set: 'size', to: 'lookup.value', row: { remarks: 'no' } }
const HIGHEST = { prefer: 'highest' }

const RECORD_CASES: readonly PlaceCase[] = [
  {
    ...{ at: 'record_types/*/key/*', kind: 'identity', where: 'record_types.joint.key' },
    ...{ field: TEXT, ops: [put([...JOINT, 'key'], ['plan', 'piece', 'joint_no', MARK])] },
  },
  {
    ...{ at: 'record_types/*/party_field', kind: 'identity' },
    where: 'record_types.joint.party_field',
    ...{ field: PARTY, ops: [put([...JOINT, 'party_field'], MARK)] },
  },
  {
    ...{ at: 'record_types/*/party_access/field', kind: 'identity' },
    where: 'record_types.joint.party_access.field',
    ...{ field: PARTY, ops: [put([...JOINT, 'party_access', 'field'], MARK)] },
  },
  {
    ...{ at: 'record_types/*/party_access/via/*/link/*', kind: 'identity' },
    where: 'record_types.joint.party_access.via[0].link[0]',
    field: { type: 'link', to: 'hand' },
    ops: [
      put([...JOINT, 'party_access', 'via'], [{ link: [MARK], party: 'firm', scopes: ['own'] }]),
    ],
  },
  {
    ...{ at: 'record_types/*/party_access/via/*/party', kind: 'identity' },
    // it is always one of the two fields the record type itself names
    ...{ where: 'record_types.joint.party_field', field: PARTY },
    ops: [
      put([...JOINT, 'party_field'], MARK),
      type('tag', {
        ...{ fields: { of: fieldOf('link', { to: 'joint' }) } },
        ...{ party_access: { via: [{ link: ['of'], party: MARK, scopes: ['own'] }] } },
      }),
    ],
  },
  ...(
    [
      ['fields/*', 'fields', TEXT, { fields: [MARK], link: ['hands'], party: 'firm' }],
      [
        'link/*',
        'link[0]',
        { type: 'link', to: 'hand' },
        { fields: ['remarks'], link: [MARK], party: 'firm' },
      ],
    ] as const
  ).map(([at, where, field, whole]): PlaceCase => ({
    ...{ at: `record_types/*/party_access/via/*/whole/${at}`, kind: 'identity' },
    ...{ where: `record_types.joint.party_access.via[0].whole.${where}`, field },
    ops: [
      put(
        [...JOINT, 'party_access', 'via'],
        [{ link: ['hands'], party: 'firm', scopes: ['own'], whole }],
      ),
    ],
  })),
  {
    ...{ at: 'record_types/*/party_access/via/*/whole/party', kind: 'identity' },
    ...{ where: 'record_types.joint.party_field', field: PARTY },
    ops: [
      put([...JOINT, 'party_field'], MARK),
      type('tag', {
        fields: {
          ...{ of: fieldOf('link', { to: 'joint' }), by: fieldOf('link', { to: 'hand' }) },
        },
        party_access: {
          via: [
            {
              ...{ link: ['by'], party: 'firm', scopes: ['own'] },
              whole: { fields: ['of'], link: ['of'], party: MARK },
            },
          ],
        },
      }),
    ],
  },
  {
    ...{ at: 'record_types/*/describe/*', kind: 'screen', where: 'record_types.joint.describe' },
    ...{ field: TEXT, ops: [put([...JOINT, 'describe'], [MARK])] },
  },
  {
    ...{ at: 'record_types/*/decided_together/*/*', kind: 'rule' },
    where: 'record_types.joint.decided_together[0]',
    field: { ...TEXT, replace_by: ['writer'] },
    ops: [
      put([...FIELDS, 'other'], fieldOf('text', { replace_by: ['writer'] })),
      put([...JOINT, 'decided_together'], [['other', MARK]]),
    ],
  },
  {
    ...{ at: 'record_types/*/measures/*', kind: 'rule', where: 'record_types.joint.measures.bulk' },
    ...{ field: NUMBER, ops: [put([...JOINT, 'measures'], { bulk: MARK })] },
  },
  {
    ...{ at: 'record_types/*/archived_fields/*/field', kind: 'rule', field: NUMBER },
    where: 'record_types.joint.archived_fields.gone.formula',
    ops: [
      put([...JOINT, 'archived_fields'], {
        gone: {
          field: fieldOf('computed', { formula: { op: 'mul', args: [MARK, 2] } }),
          ...{ places: [], roles: {} },
        },
      }),
    ],
  },
  {
    ...{ at: 'record_types/*/field_groups/*/fields/*', kind: 'rule', field: FLAG },
    where: 'record_types.joint.field_groups.sides.fields.heat.visible_when.field',
    ops: [
      put([...JOINT, 'field_groups', 'sides', 'fields', 'heat', 'visible_when'], {
        ...{ field: MARK, is: true },
      }),
    ],
  },
]

/** Another field that asks for it, as a part of the definition of the joints or of what they are linked to. */
const beside = (
  at: string,
  [where, def]: readonly [string, object],
  field: object,
  home = 'joint',
): PlaceCase => ({
  ...{ at, kind: 'rule', where: `record_types.${home}.fields.other${where}`, field },
  ops: [put(['record_types', home, 'fields', 'other'], { label: named('Other'), ...def })],
})
/** From the joints a hand is on. */
const rolled = (more: object): object => ({ type: 'rollup', from: 'joint.hands', ...more })

export const MARKED = {
  cases: [
    { when: isSet, value: 1 },
    { otherwise: true, value: 0 },
  ],
}
const FIELD_CASES: readonly PlaceCase[] = [
  beside(
    'record_types/*/fields/*',
    ['.visible_when.field', { ...TEXT, visible_when: { field: MARK, is: true } }],
    FLAG,
  ),
  beside(
    'field/visible_when',
    ['.visible_when.all[0].field', { ...TEXT, visible_when: { all: [isSet] } }],
    TEXT,
  ),
  beside(
    'field/formula',
    ['.formula', { type: 'computed', formula: { op: 'mul', args: [MARK, 2] } }],
    NUMBER,
  ),
  beside('expression', ['.formula', { type: 'computed', formula: MARK }], NUMBER),
  beside(
    'expression/args/*',
    [
      '.formula',
      { type: 'computed', formula: { op: 'add', args: [1, { op: 'mul', args: [MARK, 2] }] } },
    ],
    NUMBER,
  ),
  beside(
    'expression/cases/*/when',
    [
      '.formula.cases[0].when.field',
      {
        type: 'computed',
        formula: {
          cases: [
            { when: isSet, value: 1 },
            { otherwise: true, value: 0 },
          ],
        },
      },
    ],
    TEXT,
  ),
  beside(
    'expression/cases/*/value',
    [
      '.formula',
      {
        type: 'computed',
        formula: {
          cases: [
            { when: { field: 'is_spare', is: true }, value: { op: 'mul', args: [MARK, 2] } },
            { otherwise: true, value: 0 },
          ],
        },
      },
    ],
    NUMBER,
  ),
  // conditions inside an expression inside another
  beside(
    'expression/cases/*/when',
    [
      '.formula.args[1].cases[0].when.field',
      { type: 'computed', formula: { op: 'add', args: ['size', MARKED] } },
    ],
    TEXT,
  ),
  beside(
    'expression/cases/*/when',
    [
      '.formula.cases[0].value.cases[0].when.field',
      {
        type: 'computed',
        formula: {
          cases: [
            { when: { field: 'is_spare', is: true }, value: MARKED },
            { otherwise: true, value: 0 },
          ],
        },
      },
    ],
    TEXT,
  ),
  beside(
    'field/from',
    ['.from', { type: 'rollup', from: `joint.${MARK}`, aggregate: 'count' }],
    { type: 'link', to: 'hand' },
    'hand',
  ),
  beside('field/field', ['.field', rolled({ aggregate: 'sum', field: MARK })], NUMBER, 'hand'),
  beside(
    'field/order_by',
    ['.order_by', rolled({ aggregate: 'latest', field: 'size', order_by: MARK })],
    DATE,
    'hand',
  ),
  beside(
    'field/where',
    ['.where.field', rolled({ aggregate: 'count', where: isSet })],
    TEXT,
    'hand',
  ),
  beside(
    'field/through/*',
    [
      '.through.share.visible_when.field',
      {
        ...{ type: 'link', to: 'hand', many: true },
        through: { share: { ...fieldOf('number'), visible_when: isSet } },
      },
    ],
    TEXT,
  ),
  beside(
    'field/columns/*',
    [
      '.columns.point.visible_when.field',
      {
        ...{ type: 'table', rows: 'free' },
        columns: { point: { ...fieldOf('text'), visible_when: isSet } },
      },
    ],
    TEXT,
  ),
  {
    ...{ at: 'field/by', kind: 'rule', where: 'record_types.piece.fields.other.by' },
    field: { type: 'link', to: 'piece' },
    ops: [
      metric({ ...count, group_by: [MARK] }),
      put(['record_types', 'piece', 'fields', 'other'], {
        ...fieldOf('rollup', { metric: 'made', by: `joint.${MARK}` }),
      }),
    ],
  },
]

/** Conditions inside conditions, in the filter of a template: it takes every form there is. */
const condition = (at: string, where: string, asked: object, field: object = TEXT): PlaceCase => ({
  ...{ at: `condition/${at}`, kind: 'report', where: `templates.made.where${where}`, field },
  ops: [template({ where: asked })],
})
const CONDITION_CASES: readonly PlaceCase[] = [
  condition('field', '.field', isSet),
  condition('all/*', '.all[0].field', { all: [isSet] }),
  condition('any/*', '.any[1].field', { any: [{ field: 'size', gt: 1 }, isSet] }),
  condition('not', '.not.field', { not: isSet }),
  condition('{operator}', '.gt', { field: 'size', gt: `this.${MARK}` }, NUMBER),
  condition(
    'each',
    '.each',
    { field: 'nick', each: MARK, is_not: null },
    { type: 'link', to: 'hand', many: true },
  ),
  {
    ...{ at: 'condition/where', kind: 'report', where: 'templates.made.where.where.field' },
    field: TEXT,
    ops: [
      template({
        record_type: 'hand',
        where: { related: 'joint', where: isSet, count: { gt: 0 } },
      }),
    ],
  },
]

const flow = (at: string, where: string, set: object, field: object = TEXT): PlaceCase => ({
  ...{ at: `workflows/${at}`, kind: 'rule', where: `workflows.${where}`, field },
  ops: [put(['workflows', 'made_flow'], set)],
})
const STEPS = {
  ...{ ...jobs, record_type: 'joint', kind: 'inspection', state_field: 'made_state' },
}
const WORKFLOW_CASES: readonly PlaceCase[] = [
  flow('*/guards/*/when', 'made_flow.guards[0].when.field', {
    ...STATES,
    guards: [{ to: 'closed', when: isSet, else: 'block', message: label }],
  }),
  flow('*/steps/*/repeat/until', 'made_flow.steps.open.repeat.until.field', {
    ...STEPS,
    steps: [{ id: 'open', label, submit_roles: ['writer'], repeat: { until: isSet, max: 3 } }],
  }),
  {
    ...{ at: 'workflows/inspection_plans/*/when', kind: 'rule', field: TEXT },
    where: 'workflows.inspection_plans[0].when.field',
    ops: [
      QUEUED,
      put(
        ['workflows', 'inspection_plans'],
        [{ ...jobs, id: 'made', workflow: 'made_flow', when: isSet, steps: {} }],
      ),
    ],
  },
]

const ruled = (
  at: string,
  where: string,
  op: FixtureOp | readonly FixtureOp[],
  field: object = TEXT,
): PlaceCase => ({
  ...{ at: `rules/*/${at}`, kind: 'rule', where: `rules.made${where}`, field },
  ops: [TABLE, ...[op].flat()] as readonly FixtureOp[],
})
const HANDS = { record_type: 'hand' }
/** The joints are the rows, and a hand is what is filled in. */
const inHands = (
  make: typeof doing,
  row: object,
  match: readonly { readonly field: string; readonly [more: string]: unknown }[],
): FixtureOp =>
  make(
    { set: 'tall', to: 'lookup.volume', row },
    {
      ...{ ...HANDS, lookup: { table: 'joint', match, ...HIGHEST } },
      on: ['create', ...match.map(({ field }) => `update:${field}`)],
    },
  )
const RULE_CASES: readonly PlaceCase[] = [
  ruled('on/*', '.on', doing({ set: 'size', to: 1 }, { on: [`update:${MARK}`] })),
  ruled('when', '.when.field', doing({ set: 'size', to: 1 }, { when: isSet })),
  ruled('lookup/match/*', '.lookup.match', [
    put(['record_types', 'norm', 'fields', MARK], fieldOf('text', { required: true })),
    doing(FROM_ROW, { ...lookup([MARK]), on: ['create', `update:${MARK}`] }),
  ]),
  ruled(
    'lookup/match/*/field',
    '.lookup.match',
    doing(FROM_ROW, {
      ...lookup([{ field: MARK, in: 'zones' }], HIGHEST),
      on: ['create', `update:${MARK}`],
    }),
    { type: 'choice', options: 'zones' },
  ),
  ...(
    [
      ['in', 'state', { in: MARK }, { type: 'choice', options: 'zones', many: true }],
      ['from', 'length', { from: MARK, to: 'size' }, { ...NUMBER, unit: 'in' }],
      ['to', 'length', { from: 'size', to: MARK }, { ...NUMBER, unit: 'in' }],
    ] as const
  ).map(([key, own, of, field]) =>
    ruled(
      `lookup/match/*/${key}`,
      '.lookup.match',
      [
        put([...HAND, 'length'], fieldOf('number', { unit: 'in' })),
        put([...HAND, 'tall'], fieldOf('number', { unit: 'l' })),
        inHands(doing, { nick: 'joint_no' }, [{ field: own, ...of }]),
      ],
      field,
    ),
  ),
  ruled('do/*/row/*', '.do[0].row.nick', [
    put([...HAND, 'tall'], fieldOf('number', { unit: 'l' })),
    inHands(doing, { nick: MARK }, [{ field: 'state', in: 'ways' }]),
  ]),
  ruled('do/*/set', '.do[0].set', doing({ set: MARK, to: 'x' })),
  ruled('do/*/to', '.do[0].to', doing({ set: 'size', to: `this.${MARK}` }), NUMBER),
  ruled(
    'do/*/row/{keys}',
    `.do[0].row.${MARK}`,
    doing(
      { set: 'size', to: 'lookup.value', row: { [MARK]: 'no' } },
      { ...lookup([{ field: 'zone', in: 'zones' }], HIGHEST), on: ['create', 'update:zone'] },
    ),
  ),
  ruled(
    'do/*/values/{keys}',
    '.do[0].values',
    doing({ create: 'joint', values: { [MARK]: 'x' } }, HANDS),
  ),
  ruled(
    'do/*/values/*',
    '.do[0].values.remarks',
    doing({ create: 'joint', values: { remarks: `this.${MARK}` } }),
  ),
  ruled(
    'do/*/collect',
    '.do[0]',
    doing({ create: 'joint', values: { grade: 'x' }, collect: MARK }, HANDS),
    { type: 'link', to: 'hand', many: true },
  ),
  ruled(
    'do/*/candidates/where',
    '.do[0].candidates.where.field',
    doing({ assign: 'joint', count: 1, candidates: { record_type: 'joint', where: isSet } }, HANDS),
  ),
  ruled(
    'do/*/prefer/*',
    '.do[0].prefer',
    doing(
      { assign: 'joint', count: 1, candidates: { record_type: 'joint' }, prefer: [`same:${MARK}`] },
      HANDS,
    ),
  ),
  ruled(
    'do/*/source_field',
    '.do[0]',
    doing(
      { assign: 'joint', count: 1, candidates: { record_type: 'plan' }, source_field: MARK },
      HANDS,
    ),
    { type: 'link', to: 'hand' },
  ),
  ruled(
    'do/*/target_field',
    '.do[0]',
    doing({ assign: 'joint', count: 1, candidates: { record_type: 'plan' }, target_field: MARK }),
    PLANS,
  ),
  ruled(
    'do/*/task/values/{keys}',
    '.do[0].task.values',
    doing({ task: { record_type: 'joint', values: { [MARK]: 'x' } } }, HANDS),
  ),
  ruled(
    'do/*/task/values/*',
    '.do[0].task.values.remarks',
    doing({ task: { record_type: 'joint', values: { remarks: `this.${MARK}` } } }),
  ),
  ruled(
    'do/*/notify/to',
    '.do[0].notify.to',
    doing({ notify: { to: `field:${MARK}`, message: label } }),
    { type: 'user' },
  ),
  ruled('check', '.check.field', rule({ check: isSet, else: 'block', message: label })),
  ruled(
    'exception_field',
    '',
    rule({
      ...{ check: { field: 'size', gt: 1 }, else: 'block', message: label, exception_field: MARK },
    }),
  ),
  {
    ...{ at: 'project/groupings/*/groups/*/when', kind: 'rule', field: TEXT },
    where: 'project.groupings.made.groups[0].when.field',
    ops: [
      put(['project', 'groupings'], {
        made: {
          ...{ ...jobs, record_type: 'joint' },
          groups: [
            { id: 'one', label, when: isSet },
            { id: 'rest', label, otherwise: true },
          ],
        },
      }),
    ],
  },
]

export const PLACE_CASES_OF_RULES: readonly PlaceCase[] = [
  ...RECORD_CASES,
  ...FIELD_CASES,
  ...CONDITION_CASES,
  ...WORKFLOW_CASES,
  ...RULE_CASES,
]
