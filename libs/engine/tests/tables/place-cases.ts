/**
 * One made-up definition for every place that can name a field (field-places.ts), with the field `mark` of the joints in
 * it. `where` is written by hand: what is said of the place when somebody wants to take the column away.
 */
import type { FixtureOp } from '@qualitek/definition/testing'
import { MARKED, PLACE_CASES_OF_RULES } from './place-cases-rules.ts'
import {
  count,
  DASHBOARD,
  DATE,
  fieldOf,
  FIELDS,
  FILE,
  FORM,
  isSet,
  jobs,
  label,
  layer,
  MARK,
  measured,
  metric,
  NUMBER,
  PLANS,
  put,
  QUEUED,
  said,
  source,
  template,
  TEXT,
  type,
  VIEW,
  view,
} from './place-parts.ts'
import type { PlaceCase } from './place-parts.ts'

const calculated = (
  at: string,
  where: string,
  calculation: object,
  field: object = NUMBER,
): readonly PlaceCase[] => [
  {
    ...{ at: `metrics/*/${at}`, kind: 'metric', where: `metrics.made.${where}`, field },
    ops: [measured(calculation)],
  },
  {
    ...{ at: `metrics/*/variants/*/${at}`, kind: 'metric', field },
    where: `metrics.made.variants[0].${where}`,
    ops: [
      measured({
        variants: [
          { when: { field: 'size', gt: 1 }, ...calculation },
          { otherwise: true, count: '*' },
        ],
      }),
    ],
  },
]
/** A type with a number of one text, a link to it, and an upload that has the link among its columns. */
const OPENED = type('opened', { fields: {} })
const LINKED = { type: 'link', to: 'opened' }
const uploaded = {
  ...{ ...jobs, record_type: 'joint', mode: 'insert' },
  columns: { No: 'joint_no', Mark: MARK },
}
const half = (part: 'num' | 'den', of: object): object => ({
  ratio: { num: { count: '*' }, den: { count: '*' }, [part]: of },
})
const OTHERWISE = { otherwise: true, value: 0 }
const SIZED = { field: 'size', gt: 1 }
const METRIC_CASES: readonly PlaceCase[] = [
  {
    ...{ at: 'metrics/*/where', kind: 'metric', where: 'metrics.made.where.field', field: TEXT },
    ops: [metric({ ...count, where: isSet })],
  },
  {
    ...{ at: 'metrics/*/formula', kind: 'metric', where: 'metrics.made.formula', field: NUMBER },
    ops: [metric({ ...count }), measured({ formula: { op: 'mul', args: [MARK, 2] } })],
  },
  ...[
    MARKED,
    { op: 'add', args: [1, MARKED] },
    { cases: [{ when: { all: [{ not: isSet }] }, value: 1 }, OTHERWISE] },
    { cases: [{ when: { any: [SIZED, isSet] }, value: 1 }, OTHERWISE] },
    { cases: [{ when: SIZED, value: MARKED }, OTHERWISE] },
    { cases: [{ when: SIZED, value: { op: 'mul', args: [MARK, 2] } }, OTHERWISE] },
  ].map((formula): PlaceCase => ({
    ...{ at: 'metrics/*/formula', kind: 'metric', where: 'metrics.made.formula', field: NUMBER },
    ops: [measured({ formula })],
  })),
  {
    ...{ at: 'metrics/*/group_by/*', kind: 'metric', where: 'metrics.made.group_by', field: DATE },
    ops: [metric({ ...count, group_by: [`month:${MARK}`] })],
  },
  {
    ...{ at: 'metrics/*/variants/*/when', kind: 'metric', field: TEXT },
    where: 'metrics.made.variants[0].when.field',
    ops: [
      measured({
        variants: [
          { when: isSet, count: '*' },
          { otherwise: true, count: '*' },
        ],
      }),
    ],
  },
  ...(['metrics/*/target/notify', 'recipients'] as const).map((at): PlaceCase => ({
    ...{ at, kind: 'metric', where: 'metrics.made.target.notify', field: { type: 'user' } },
    ops: [metric({ ...count, target: { value: 1, direction: 'max', notify: `field:${MARK}` } })],
  })),
  ...calculated('count', 'count.field', { count: isSet }, TEXT),
  ...calculated('sum', 'sum', { sum: MARK }),
  ...calculated('avg', 'avg', { avg: MARK }),
  ...calculated('count_distinct', 'count_distinct', { count_distinct: MARK }),
  ...(['num', 'den'] as const).flatMap((part) => [
    ...calculated(`ratio/${part}/count`, `ratio.${part}.field`, half(part, { count: isSet }), TEXT),
    ...calculated(`ratio/${part}/sum`, `ratio.${part}`, half(part, { sum: MARK })),
    ...calculated(
      `ratio/${part}/count_distinct`,
      `ratio.${part}`,
      half(part, { count_distinct: MARK }),
    ),
    ...calculated(
      `ratio/${part}/where`,
      `ratio.${part}.where.field`,
      half(part, { sum: 'size', where: isSet }),
      TEXT,
    ),
  ]),
  {
    ...{ at: 'views:dashboard/*/filters/*', kind: 'metric', where: 'views.made.filters' },
    ...{ field: TEXT, ops: [metric(count), view({ ...DASHBOARD, filters: [MARK] })] },
  },
  {
    ...{ at: 'views:dashboard/*/parts/*/group_by/*', kind: 'metric', field: DATE },
    where: 'views.made.parts[0]',
    ops: [
      metric({ ...count, group_by: [`month:${MARK}`] }),
      view({
        ...{ type: 'dashboard' },
        parts: [{ kind: 'bar', metric: 'made', group_by: [`month:${MARK}`] }],
      }),
    ],
  },
]

const schedule = (more: object): FixtureOp =>
  put(['schedules'], [{ ...jobs, id: 'made', at: '07:00', days: 'daily', do: more }])
const reported = (
  at: string,
  where: string,
  ops: readonly FixtureOp[],
  field: object = TEXT,
): PlaceCase => ({ at, kind: 'report', where, field, ops })
const REPORT_CASES: readonly PlaceCase[] = [
  reported('templates/*/where', 'templates.made.where.field', [template({ where: isSet })]),
  reported('templates/*/bindings/*', "templates.made.bindings['{{mark}}']", [
    template({ bindings: { '{{mark}}': MARK } }),
  ]),
  reported(
    'templates/*/tables/*/rows',
    'templates.made.tables[0].rows',
    [template({ tables: [{ anchor: '{{rows}}', rows: MARK, columns: ['hand_no'] }] })],
    { type: 'link', to: 'hand', many: true },
  ),
  reported('templates/*/tables/*/columns/*', 'templates.made.tables[0].columns', [
    template({ scope: 'list', tables: [{ anchor: '{{rows}}', rows: 'records', columns: [MARK] }] }),
  ]),
  reported(
    'templates/*/parts/*/files',
    'templates.made.parts[0].files',
    [
      put(['templates', 'made'], {
        ...{ ...jobs, scope: 'bundle', record_type: 'joint', output: ['pdf'] },
        parts: [{ files: MARK }],
      }),
    ],
    FILE,
  ),
  reported(
    'schedules/*/do/send/to',
    'schedules.made.send.to',
    [template({}), schedule({ send: { template: 'made', to: `field:${MARK}` } })],
    { type: 'user' },
  ),
  reported(
    'schedules/*/do/notify/to',
    'schedules.made.notify.to',
    [QUEUED, schedule({ notify: { queue: 'made_flow', to: `field:${MARK}`, message: label } })],
    { type: 'user' },
  ),
  // told to nobody of a workflow: which records the field is of, nobody can say
  reported(
    'schedules/*/do/notify/to',
    'schedules.made.notify.to',
    [schedule({ notify: { to: `field:${MARK}`, message: label } })],
    { type: 'user' },
  ),
  reported('data_sources/*/fields/*', 'data_sources.made', [
    put(
      ['data_sources'],
      [
        {
          ...{ id: 'made', ...jobs, type: 'weather', location: { lat: 1, lon: 1 } },
          ...{ fields: [MARK], record_type: 'joint' },
        },
      ],
    ),
  ]),
]

const grid = (at: string, where: string, set: object, field: object = TEXT): PlaceCase => ({
  ...{ at: `views:grid/*/${at}`, kind: 'screen', where: `views.joints.${where}`, field },
  ops: Object.entries(set).map(([key, value]) => put([...VIEW, key], value)),
})
const shown = (at: string, where: string, more: object, field: object = TEXT): PlaceCase => ({
  ...{ at: `views:${at}`, kind: 'screen', where: `views.made${where}`, field },
  ops: [view(more)],
})
const SCREEN_CASES: readonly PlaceCase[] = [
  {
    ...{ at: 'views:grid/*/where', kind: 'screen', where: 'views.joints.where.field', field: TEXT },
    // no row is added to a table with a filter of its own
    ops: [put([...VIEW, 'where'], isSet), { at: [...VIEW, 'new_row'], remove: true }],
  },
  grid('saved_filters/*/where', 'saved_filters[0].field', {
    saved_filters: [{ label, where: isSet }],
  }),
  grid('sort/*', 'sort', { sort: [`-${MARK}`] }),
  grid('frozen/*', 'frozen', { frozen: [MARK] }),
  grid('new_row/carry/*', 'new_row.carry[0]', { new_row: { carry: [MARK] } }),
  grid(
    'new_row/carry/*/field',
    'new_row.carry[0]',
    { new_row: { carry: [{ field: MARK, with: ['size'] }] } },
    PLANS,
  ),
  grid('new_row/carry/*/with/*', 'new_row.carry[0].with', {
    new_row: { carry: [{ field: 'plan', with: [MARK] }] },
  }),
  grid(
    'new_row/carry/*/with/*/field',
    'new_row.carry[0].with',
    { new_row: { carry: [{ field: 'plan', with: [{ field: MARK, from: 'zone' }] }] } },
    { type: 'choice', options: 'zones' },
  ),
  {
    ...{ at: 'views:grid/*/new_row/carry/*/with/*/from', kind: 'screen' },
    ...{ where: 'views.joints.new_row.carry[0].with', field: { type: 'choice', options: 'zones' } },
    ops: [
      put([...FIELDS, 'before'], fieldOf('link', { to: 'joint' })),
      put([...VIEW, 'columns'], ['before', 'zone', MARK]),
      put([...VIEW, 'new_row'], {
        carry: [{ field: 'before', with: [{ field: 'zone', from: MARK }] }],
      }),
    ],
  },
  grid('new_row/next', 'new_row.next', { new_row: { next: MARK } }),
  shown('form/*/reads_as/parts/*/texts/*/*', '.reads_as.parts[0].texts[0]', {
    ...FORM,
    reads_as: { parts: [{ texts: [said(`{${MARK}}`)] }] },
  }),
  shown('form/*/reads_as/values/*/texts/*/*', '.reads_as.values[0].texts[0]', {
    ...FORM,
    reads_as: {
      ...{ parts: [{ texts: [said('{size}')] }], values: [{ texts: [said(`{${MARK}}`)] }] },
    },
  }),
  shown('detail/*/header/*', '.header', {
    ...{ type: 'detail', record_type: 'joint', header: [MARK] },
  }),
  shown('detail/*/sections/*/fields/*', '.sections[0]', {
    ...{ type: 'detail', record_type: 'joint', sections: [{ label, fields: ['size', MARK] }] },
  }),
  ...(
    [
      ['detail', { record_type: 'joint' }],
      ['matrix', { record_type: 'joint', source: 'records', rows: 'zone', columns: 'ways' }],
      ['plan', { record_type: 'joint', image: 'made.png' }],
    ] as const
  ).map(([one, more]): PlaceCase => ({
    ...{ at: `views:${one}/*/extensions/*/fields/*`, kind: 'screen' },
    ...{ where: 'views.made.extensions[0]', field: { ...TEXT, module: 'site' } },
    ops: [
      view({
        ...{ type: one, ...more, ...(one === 'matrix' ? { cell: 'count' } : {}) },
        extensions: [{ module: 'site', fields: [MARK] }],
      }),
    ],
  })),
  {
    ...{ at: 'views:queue/*/editable/*', kind: 'screen', where: 'views.made.editable' },
    ...{ field: TEXT },
    ops: [
      QUEUED,
      view({ type: 'queue', workflow: 'made_flow', step: 'open', editable: ['size', MARK] }),
    ],
  },
  ...(['rows', 'columns', 'cell'] as const).map((part) =>
    shown(`matrix/*/${part}`, `.${part}`, {
      ...{ type: 'matrix', record_type: 'joint', source: 'records' },
      ...{ rows: 'zone', columns: 'ways', cell: 'count', [part]: MARK },
    }),
  ),
  {
    ...{ at: 'imports/*/match/*', kind: 'screen', where: 'imports.made.match', field: TEXT },
    ops: [
      put(['imports', 'made'], {
        ...{ ...jobs, record_type: 'joint', mode: 'upsert', match: [MARK] },
        columns: { No: 'joint_no', Mark: MARK },
      }),
    ],
  },
  // both name links only, which are never taken away
  {
    ...{ at: 'imports/*/open/*', kind: 'screen', where: 'imports.made.open' },
    ...{ field: LINKED, ops: [OPENED, put(['imports', 'made'], { ...uploaded, open: [MARK] })] },
  },
  ...(['{keys}', '*'] as const).map((part): PlaceCase => {
    const [held, used] = part === '*' ? ['other', MARK] : [MARK, 'other']
    return {
      ...{ at: `imports/*/stand_in/${part}`, kind: 'screen', where: 'imports.made.stand_in' },
      field: LINKED,
      ops: [
        OPENED,
        put(['record_types', 'joint', 'fields', 'other'], fieldOf('link', { to: 'opened' })),
        put(['record_types', 'joint', 'key'], ['joint_no', held]),
        put(['imports', 'made'], {
          ...uploaded,
          columns: { ...uploaded.columns, Other: 'other' },
          ...{ open: [held], stand_in: { [held]: used } },
        }),
      ],
    }
  }),
  {
    ...{ at: 'imports/*/then/link', kind: 'screen', where: 'imports.first.then', field: LINKED },
    ops: [
      OPENED,
      put(['imports', 'made'], {
        ...{ ...jobs, record_type: 'joint', mode: 'upsert', match: ['joint_no'] },
        columns: { No: 'joint_no' },
      }),
      put(['imports', 'first'], {
        ...{ ...jobs, record_type: 'opened', mode: 'upsert', match: ['no'], columns: { No: 'no' } },
        then: { import: 'made', link: MARK },
      }),
    ],
  },
  {
    ...{ at: 'scene/sources/*/from', kind: 'screen', where: 'scene.sources.made', field: FILE },
    ops: [
      source({
        from: `joint.${MARK}`,
        objects: { point: { record_type: 'joint', match: ['joint_no'] } },
      }),
    ],
  },
  {
    ...{ at: 'scene/sources/*/objects/*/match/*', kind: 'screen', field: TEXT },
    where: 'scene.sources.made.objects.point.match',
    ops: [
      put([...FIELDS, 'sheet'], fieldOf('file')),
      source({
        from: 'joint.sheet',
        objects: { point: { record_type: 'joint', match: [MARK] } },
      }),
    ],
  },
  {
    ...{ at: 'scene/layers/*/color_by', kind: 'screen', where: 'scene.layers.made.color_by' },
    ...{
      field: { type: 'choice', options: 'zones' },
      ops: [layer({ color_by: MARK, palette: 'options' })],
    },
  },
  {
    ...{ at: 'scene/layers/*/scale/*/{operator}', kind: 'screen', field: NUMBER },
    where: 'scene.layers.made.scale',
    ops: [
      layer({
        color_by: 'size',
        scale: [{ color: '#000000', is: `this.${MARK}` }],
      }),
    ],
  },
  {
    ...{ at: 'scene/layers/*/visible_when', kind: 'screen', field: TEXT },
    ...{
      where: 'scene.layers.made.visible_when.field',
      ops: [layer({ color_by: 'zone', palette: 'options', visible_when: isSet })],
    },
  },
]

export const PLACE_CASES: readonly PlaceCase[] = [
  ...PLACE_CASES_OF_RULES,
  ...METRIC_CASES,
  ...REPORT_CASES,
  ...SCREEN_CASES,
]

export interface CleanedCase {
  readonly at: string
  readonly field: object
  readonly ops: readonly FixtureOp[]
}
const OF_SITE = { ...TEXT, module: 'site' }
const inMenu = put(['modules', 'jobs', 'menu'], ['joints', 'made'])
const ofRole = (list: string): CleanedCase => ({
  at: `roles/*/${list}/*/*`,
  field: TEXT,
  ops: [put(['roles', 'looker', list], { joint: ['zone', MARK] })],
})
/** A place each from which the column goes and to which it comes back, beside the table it is a column of. */
export const CLEANED_CASES: readonly CleanedCase[] = [
  { at: 'views:grid/*/columns/*', field: TEXT, ops: [] },
  { at: 'views:grid/*/filters/*', field: TEXT, ops: [put([...VIEW, 'filters'], [MARK, 'zone'])] },
  { at: 'views:grid/*/extensions/*/fields/*', field: OF_SITE, ops: [] },
  {
    at: 'views:grid/*/extensions/*/filters/*',
    field: OF_SITE,
    ops: [put([...VIEW, 'extensions'], [{ module: 'site', fields: [MARK], filters: [MARK] }])],
  },
  { at: 'views:form/*/sections/*/fields/*', field: TEXT, ops: [view(FORM)] },
  {
    at: 'views:form/*/extensions/*/fields/*',
    field: OF_SITE,
    ops: [
      view({
        ...{ type: 'form', record_type: 'joint', sections: [{ label, fields: ['zone'] }] },
        extensions: [{ module: 'site', fields: [MARK] }],
      }),
    ],
  },
  {
    at: 'views:queue/*/columns/*',
    field: TEXT,
    ops: [QUEUED, view({ type: 'queue', workflow: 'made_flow', step: 'open', columns: [MARK] })],
  },
  {
    at: 'imports/*/columns/*',
    field: TEXT,
    ops: [
      put(['imports', 'made'], {
        ...{ ...jobs, record_type: 'joint', mode: 'insert' },
        columns: { Mark: MARK, No: 'joint_no', 'Mark again': MARK },
      }),
    ],
  },
  ...['hidden_fields', 'readonly_fields', 'visible_fields'].map(ofRole),
]
/** The field past a link, in the table of other records: it goes from there as well. */
export const PAST_A_LINK: readonly FixtureOp[] = [
  type('tag', { fields: { of: fieldOf('link', { to: 'joint' }) } }),
  view({
    ...{ type: 'grid', record_type: 'tag', edit: 'inline' },
    ...{ columns: ['no', `of.${MARK}`, 'of.zone'], filters: [`of.${MARK}`] },
  }),
  inMenu,
]
