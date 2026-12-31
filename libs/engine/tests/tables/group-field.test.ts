// A field that is added to a group (decision 0031, 6b-5; K81 to K83): it stands in every item as the last, whoever is not
// of the house does not hear of it until it is opened, and a group the program writes in gets none.
import { applyPatch, validateDefinition } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { entries, get, keys } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import {
  columnLabel,
  compileAccess,
  effectiveAccess,
  groupFacts,
  isGroupOpen,
  MAX_COLUMNS,
  parseGroupField,
  planAddGroupField,
  viewDefinition,
} from '../../src/index.ts'
import type {
  Access,
  ColumnRight,
  GroupFieldPlan,
  OpenColumn,
  OutsideRole,
  WithoutPlace,
} from '../../src/index.ts'
import { arrangedBlocks } from '../../src/arrange/index.ts'
import { cardOf } from '../../src/cards/index.ts'
import { change, readRealDefinition, role } from '../support.ts'
import { named } from '../view-fixture.ts'
import { accessOf, FIELD, idsOf, JOINTS, OTHER_FIELD, OWNER } from './support.ts'

const VIEW = ['views', 'joints']
const PATH = `sides.${FIELD}`
const PAPER: WithoutPlace = { type: 'text', label: 'Certificate no' }
const sides = { view: 'joints', group: 'sides' }
const both = (text: string): object => ({ tr: text, en: text })

interface Asked {
  readonly column?: WithoutPlace
  readonly open?: readonly OpenColumn[]
  readonly field?: string
}
const plan = (
  definition: JsonObject,
  { column = PAPER, open = [], field = FIELD }: Asked = {},
): ReturnType<typeof planAddGroupField> =>
  planAddGroupField(definition, { ...sides, column, open }, idsOf(field), OWNER)
function planned(definition: JsonObject, asked: Asked = {}): GroupFieldPlan {
  const done = plan(definition, asked)
  if (!done.ok)
    throw new Error(
      [JSON.stringify(done), ...validateDefinition(definition).map((one) => one.message)].join(
        '\n',
      ),
    )
  return done
}
const groupIn = (definition: JsonObject): JsonObject =>
  get(
    get(get(get(definition['record_types'], 'joint'), 'field_groups'), 'sides'),
    'fields',
  ) as never
/** The account's own, who sees every field. */
const ofHouse = (definition: JsonObject): Access =>
  effectiveAccess(compileAccess(definition), OWNER)
const pathsIn = (definition: JsonObject, item = 'left'): readonly string[] =>
  (compileAccess(definition).tables.get('joints')?.columns ?? []).flatMap(({ path }) =>
    path.startsWith(`${item}.`) ? [path.slice(item.length + 1)] : [],
  )

describe('a field that is added to a group', () => {
  it('stands in every item as the last, one after the other as they were added (K81)', () => {
    const first = planned(JOINTS)
    expect(groupIn(first.definition)[FIELD]).toEqual({
      ...{ type: 'text', label: both('Certificate no'), custom: true, order: 1 },
    })
    // an id that comes before that of the first
    const other = 'field_000000000001'
    const second = planned(first.definition, {
      ...{ field: other, column: { type: 'number', label: 'Lot', unit: 'mm' } },
    })
    expect(groupIn(second.definition)[other]).toMatchObject({ unit: 'mm', order: 2 })
    for (const item of ['left', 'right', 'old'])
      expect(pathsIn(second.definition, item)).toEqual(['heat', 'metal', FIELD, other])
    expect(get(get(second.definition['views'], 'joints'), 'filters')).toEqual([
      ...[
        'zone',
        ...[FIELD, other].flatMap((one) => ['left', 'right', 'old'].map((i) => `${i}.${one}`)),
      ],
    ])
    expect(applyPatch(first.definition, first.inverse)).toMatchObject({ definition: JOINTS })
    expect(first.effect).toMatchObject({
      ...{ kind: 'group_field', group: named('sides'), table: named('joints') },
      tables: [named('joints')],
    })
    expect(first.effect.names.map((name) => name['en'])).toEqual([
      ...['left en, Certificate no', 'right en, Certificate no', 'old en, Certificate no'],
    ])
  })

  it('is the last also where the table is arranged, for everybody and on a screen of their own', () => {
    // not the order of the alphabet
    const order = ['left.metal', 'left.heat', 'zone', 'right.metal', 'right.heat']
    const base = change(JOINTS, {
      at: [...VIEW, 'layout'],
      set: { id: '0123456789ab', order, hidden: [] },
    })
    const { definition } = planned(base)
    for (const item of ['left', 'right'])
      expect(pathsIn(definition, item)).toEqual(['metal', 'heat', FIELD])
    // the other way round again on their own screen
    const own = ['left.heat', 'left.metal', 'zone']
    const seen = viewDefinition(ofHouse(definition), 'joints')?.view.columns ?? []
    const left = arrangedBlocks(seen, { order: own }).find(({ id }) => id.startsWith('left.'))
    expect(left?.columns.map(({ path }) => path)).toEqual([...own.slice(0, 2), `left.${FIELD}`])
    expect(seen.filter(({ comesLast }) => comesLast === true)).toHaveLength(3)
  })

  it('stands on the card behind the others of its item', () => {
    const columnsOf = (definition: JsonObject): unknown => {
      const card = cardOf(ofHouse(definition), 'joint')
      const box = card?.tabs.flatMap(({ boxes }) => boxes).find(({ kind }) => kind === 'group')
      return box?.kind === 'group' ? box.columns.map(({ path }) => path) : null
    }
    const { definition } = planned(planned(JOINTS).definition, {
      ...{ field: 'field_000000000001', column: { ...PAPER, label: 'Lot' } },
    })
    const all = ['heat', 'metal', FIELD, 'field_000000000001']
    expect(columnsOf(definition)).toEqual(all)
    // no table shows the group
    const none = change(definition, { at: [...VIEW, 'columns'], set: ['plan', 'zone'] })
    expect(columnsOf(change(none, { at: [...VIEW, 'filters'], remove: true }))).toEqual(all)
  })

  it('has the name of nothing else in the group, nor of what stands beside it', () => {
    expect(plan(JOINTS, { column: { ...PAPER, label: ' HEAT  en'.trim() } })).toMatchObject({
      ...{ code: 'column_name_taken', takenIn: { kind: 'table', label: named('joints') } },
    })
    const base = change(JOINTS, {
      at: ['record_types', 'joint', 'fields', 'zone', 'label'],
      set: both('Right en, Lot'),
    })
    expect(plan(base, { column: { ...PAPER, label: 'Lot' } })).toMatchObject({
      code: 'column_name_taken',
    })
    // under a heading it is told apart from a column by itself
    expect(plan(JOINTS, { column: { ...PAPER, label: 'zone en' } })).toMatchObject({ ok: true })
  })

  it('takes a list as a column does', () => {
    const own = planned(JOINTS, {
      column: { type: 'choice', label: 'Shift', options: ['Day', 'Night'] },
    })
    const { list } = idsOf(FIELD)
    expect(groupIn(own.definition)[FIELD]).toMatchObject({ options: list })
    expect(own.definition['option_lists']).toMatchObject({ [list]: { custom: true } })
    const ready: WithoutPlace = { type: 'choice', label: 'Where', list: 'zones' }
    expect(plan(JOINTS, { column: ready })).toMatchObject({ ok: true })
    expect(plan(JOINTS, { column: { ...ready, list: 'nothing' } })).toMatchObject({
      problems: [{ at: 'list', rule: 'enum' }],
    })
  })

  it('is a column of every table that shows the group, and too many for none of them (K81)', () => {
    const joints = get(JOINTS['views'], 'joints') as { columns: readonly string[] }
    const wide = (more: number): JsonObject => {
      const fields = Array.from({ length: more }, (_, i): FixtureOp => ({
        at: ['record_types', 'joint', 'fields', `more_${String(i)}`],
        set: { type: 'text', label: both(`more ${String(i)}`) },
      }))
      const columns = ['plan', ...fields.map((_, i) => `more_${String(i)}`), 'group:sides']
      return change(
        JOINTS,
        ...fields,
        { at: ['views', 'wide'], set: { ...joints, label: named('wide'), columns } },
        { at: ['views', 'wide', 'new_row'], remove: true },
        { at: ['modules', 'jobs', 'menu'], set: ['joints', 'wide'] },
      )
    }
    // the number of the plan and three items of two fields
    const room = MAX_COLUMNS - 7
    const { effect, definition } = planned(wide(room - 3))
    expect(effect.tables).toEqual([named('joints'), named('wide')])
    // it is filtered by in the table it was added at
    expect(get(get(definition['views'], 'wide'), 'filters')).toEqual(['zone'])
    expect(plan(wide(room - 2))).toMatchObject({ code: 'table_full', limit: MAX_COLUMNS })
  })

  it('is filtered by in the items the table shows', () => {
    const base = change(JOINTS, { at: [...VIEW, 'columns'], set: ['plan', 'group:sides:right'] })
    const lean = change(base, { at: [...VIEW, 'new_row'], remove: true })
    expect(get(get(planned(lean).definition['views'], 'joints'), 'filters')).toEqual([
      ...['zone', `right.${FIELD}`],
    ])
  })
})

describe('which group is open', () => {
  /** By hand: it changes with the packages. */
  const READY = {
    'weld.sides': true,
    'weld.ndt': false,
    'ndt_rule.rates': false,
    'test_package.ndt_progress': false,
  }
  it('every group of the ready packages (K82)', () => {
    const real = readRealDefinition()
    const groups = entries(real['record_types']).flatMap(([type, def]) =>
      keys(get(def, 'field_groups')).map((group) => [
        `${type}.${group}`,
        isGroupOpen(real, type, group),
      ]),
    )
    expect(Object.fromEntries(groups)).toEqual(READY)
  })

  const part = (set: object): FixtureOp => ({
    at: ['record_types', 'joint', 'field_groups', 'sides', 'fields', 'made'],
    set: { label: named('made'), ...set },
  })
  const rule = (more: object): FixtureOp => ({
    at: ['rules'],
    set: [
      {
        ...{ id: 'made', module: 'jobs', label: named('made'), on: ['manual'] },
        ...{ record_type: 'joint', do: [], ...more },
      },
    ],
  })
  it.each<[string, FixtureOp]>([
    ['worked out', part({ type: 'computed', formula: { op: 'add', args: ['heat'] } })],
    ['gathered', part({ type: 'rollup', from: 'hand.firm', aggregate: 'count' })],
    ['written by nobody', part({ type: 'text', editable_by: [] })],
    ['written by a rule', rule({ do: [{ set: 'left.heat', to: 'X' }] })],
    ['in every item', rule({ do: [{ set: '{method}.heat', to: 'X' }] })],
    ['beside it', rule({ do: [{ set: 'zone', to: 'X', row: { '{method}.metal': 'no' } }] })],
    ['in a record it opens', rule({ do: [{ create: 'joint', values: { 'left.heat': 'X' } }] })],
    [
      ...(['in a task'] as const),
      rule({ do: [{ task: { record_type: 'joint', values: { 'left.heat': 'X' } } }] }),
    ],
    ['read by rules', rule({ record_type: 'hand', lookup: { table: 'joint', match: ['zone'] } })],
  ])('not one with something in it that is %s', (_, op) => {
    const definition = change(JOINTS, op)
    expect(isGroupOpen(definition, 'joint', 'sides')).toBe(false)
    expect(groupFacts(definition, sides)).toMatchObject({ ok: true, isOpen: false })
    expect(plan(definition)).toEqual({ ok: false, code: 'group_not_open' })
  })

  it.each<[string, FixtureOp]>([
    ['writes elsewhere', rule({ do: [{ set: 'zone', to: 'X' }] })],
    ['writes in other records', rule({ do: [{ create: 'hand', values: { heat: 'X' } }] })],
    ['is of other records', rule({ record_type: 'hand', do: [{ set: 'left.heat', to: 'X' }] })],
  ])('one a rule leaves alone, which %s', (_, op) => {
    expect(isGroupOpen(change(JOINTS, op), 'joint', 'sides')).toBe(true)
  })

  it('is asked of a group the table names, and of no other', () => {
    expect(groupFacts(JOINTS, sides)).toMatchObject({
      ...{ ok: true, recordType: 'joint', label: named('sides'), isOpen: true },
      items: [named('left'), named('right'), named('old')],
    })
    expect(groupFacts(JOINTS, { ...sides, view: 'gone' })).toMatchObject({ code: 'not_found' })
    const none = change(JOINTS, { at: [...VIEW, 'columns'], set: ['plan', 'left.heat'] })
    for (const [definition, group] of [
      [JOINTS, 'gone'],
      [JOINTS, 'zone'],
      [none, 'sides'],
    ] as const)
      expect(groupFacts(definition, { ...sides, group })).toMatchObject({
        problems: [{ at: 'group', rule: 'enum' }],
      })
  })
})

describe('who gets it (K83)', () => {
  const FIRM = {
    ...{ party_kind: 'client', records: { joint: ['read', 'update'] } },
    label: named('firm'),
  }
  const LISTS = ['visible_fields', 'hidden_fields', 'readonly_fields']
  const withFirm = (more: object): JsonObject =>
    change(JOINTS, { at: ['roles', 'firm'], set: role({ ...FIRM, ...more }) })
  const listsIn = (definition: JsonObject): unknown =>
    LISTS.map((list) => get(get(get(definition['roles'], 'firm'), list), 'joint') ?? null)
  const firm = ({ effect }: GroupFieldPlan): OutsideRole | undefined =>
    effect.outside.find((one) => one.role === 'firm')
  const seen = (definition: JsonObject): readonly boolean[] => {
    const access = accessOf(definition, 'firm')
    const permits = access.record('joint', 'update')?.permits ?? []
    return [
      permits.some(({ visible }) => visible.has(PATH)),
      permits.some(({ writable }) => writable.has(PATH)),
    ]
  }

  const open = (may: ColumnRight): Asked => ({ open: [{ role: 'firm', may }] })
  it.each<
    [string, object, { closed: unknown; see: unknown; write: unknown; may: readonly ColumnRight[] }]
  >([
    [
      'no list names the group',
      {},
      {
        closed: [null, [PATH], null],
        see: [null, null, [PATH]],
        write: [null, null, null],
        may: ['see', 'write'],
      },
    ],
    [
      'it is shown the whole group',
      { visible_fields: { joint: ['zone', 'sides'] } },
      {
        closed: [['zone', 'sides'], [PATH], null],
        see: [['zone', 'sides'], null, [PATH]],
        write: [['zone', 'sides'], null, null],
        may: ['see', 'write'],
      },
    ],
    [
      'it only reads the whole group',
      { readonly_fields: { joint: ['sides'] } },
      {
        closed: [null, [PATH], ['sides']],
        see: [null, null, ['sides', PATH]],
        write: null,
        may: ['see'],
      },
    ],
    [
      'the whole group is hidden from it',
      { hidden_fields: { joint: ['sides'] } },
      { closed: [null, ['sides', PATH], null], see: null, write: null, may: [] },
    ],
    [
      'it is shown one field of the group',
      { visible_fields: { joint: ['sides.heat'] } },
      {
        closed: [['sides.heat'], [PATH], null],
        see: [['sides.heat', PATH], null, [PATH]],
        write: [['sides.heat', PATH], null, null],
        may: ['see', 'write'],
      },
    ],
  ])('a role outside the house of which %s', (_, more, { closed, see, write, may }) => {
    const base = withFirm(more)
    const shut = planned(base)
    expect(listsIn(shut.definition)).toEqual(closed)
    expect(seen(shut.definition)).toEqual([false, false])
    expect(firm(shut)).toMatchObject({ may, gets: 'nothing' })
    for (const [right, lists] of [
      ['see', see],
      ['write', write],
    ] as const) {
      if (lists === null) {
        // what it could not have is not given either
        expect(plan(base, open(right))).toMatchObject({ problems: [{ at: 'open', rule: 'enum' }] })
        continue
      }
      const done = planned(base, open(right))
      expect(listsIn(done.definition), right).toEqual(lists)
      expect(seen(done.definition), right).toEqual([true, right === 'write'])
      expect(firm(done)).toMatchObject({ gets: right })
    }
  })

  it('the house reads and writes it as it does the group', () => {
    const house = { ...FIRM, party_kind: 'main_contractor' }
    const lists = (more: object): unknown => {
      const base = change(JOINTS, { at: ['roles', 'firm'], set: role({ ...house, ...more }) })
      const { definition } = planned(base)
      return [listsIn(definition), seen(definition)]
    }
    expect(lists({})).toEqual([
      [null, null, null],
      [true, true],
    ])
    expect(lists({ visible_fields: { joint: ['zone', 'sides'] } })).toEqual([
      [['zone', 'sides'], null, null],
      [true, true],
    ])
    expect(lists({ visible_fields: { joint: ['zone'] } })).toEqual([
      [['zone', PATH], null, null],
      [true, true],
    ])
    expect(lists({ hidden_fields: { joint: ['sides'] } })).toEqual([
      [null, ['sides'], null],
      [false, false],
    ])
  })
})

describe('what is asked for', () => {
  it('is a new column that says no place', () => {
    expect(parseGroupField({ type: 'text', label: ' Lot ' })).toEqual({
      ...{ ok: true, column: { type: 'text', label: 'Lot' } },
    })
    const refused = (input: object): unknown => {
      const parsed = parseGroupField(input as JsonObject)
      return parsed.ok || parsed.code !== 'validation_failed' ? parsed : parsed.problems
    }
    expect(refused({ type: 'text', label: 'Lot', after: 'zone' })).toEqual([
      { at: '$', rule: 'additionalProperties' },
    ])
    expect(refused({ type: 'text', label: '' })).toEqual([{ at: 'label', rule: 'minLength' }])
    expect(refused({ type: 'rollup', label: 'Lot' })).toEqual([{ at: 'type', rule: 'enum' }])
    expect(refused([])).toEqual([{ at: '$', rule: 'type' }])
  })

  it('is called by its own name, also when it is found by its path', () => {
    const { definition } = planned(JOINTS)
    expect(columnLabel(definition, { type: 'joint', field: PATH })).toEqual(both('Certificate no'))
    for (const field of ['sides.nothing', `nothing.${FIELD}`, FIELD])
      expect(columnLabel(definition, { type: 'joint', field })).toEqual({})
  })

  it('has an id nothing in the records is known by', () => {
    const once = planned(JOINTS).definition
    expect(() => plan(once, { column: { ...PAPER, label: 'Lot' } })).toThrow(RangeError)
    expect(() => plan(JOINTS, { field: 'heat' })).toThrow(RangeError)
    expect(plan(once, { field: OTHER_FIELD, column: { ...PAPER, label: 'Lot' } }).ok).toBe(true)
  })
})
