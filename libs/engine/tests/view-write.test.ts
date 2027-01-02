// What a table says of typing into it (decision 0024 §6, §7 S1): what each cell takes, and how a row is added. Every
// expectation is written by hand from the definition in entry-fixture.ts.
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { describe, expect, it } from 'vitest'
import type { CellWrite, ViewDefinition } from '../src/index.ts'
import { ANSWER_FORM, compileRecords } from '../src/index.ts'
import {
  ENTRY,
  JOINT,
  JOINT_VIEW,
  jointsOf,
  RECORDS,
  withJoints,
  writerWith,
} from './entry-fixture.ts'
import { change, role, US } from './support.ts'
import { columnIn, named } from './view-fixture.ts'

const writes = ({ columns }: ViewDefinition): Readonly<Record<string, CellWrite>> =>
  Object.fromEntries(
    columns.flatMap(({ path, write }) => (write === undefined ? [] : [[path, write] as const])),
  )
const without = (all: object, ...gone: string[]): object =>
  Object.fromEntries(Object.entries(all).filter(([name]) => !gone.includes(name)))
const required = { required: true } as const
const free = { required: false } as const

/** What the writer types into. */
const CELLS: Readonly<Record<string, CellWrite>> = {
  firm: { field: 'firm', ...required, owner: true, shares: true },
  tester: { field: 'tester', ...free },
  plan: { field: 'plan', ...required, link: true, key: true },
  piece: { field: 'piece', ...free, link: true, within: ['plan'], key: true },
  joint_no: { field: 'joint_no', ...required, max: 500, pattern: '^[A-Z][0-9]+$', key: true },
  // the view does not list it: whoever opens joints has it, since a new one needs it
  grade: { field: 'grade', ...required, max: 500 },
  zone: { field: 'zone', ...free },
  ways: { field: 'ways', ...free, many: true },
  size: { field: 'size', ...free, min: 0.125, max: 60, decimals: 3 },
  span: { field: 'span', ...free, decimals: 1 },
  made_on: { field: 'made_on', ...free, happened: true },
  remarks: { field: 'remarks', ...free, max: 10_000 },
  is_spare: { field: 'is_spare', ...free },
  // it may be left empty while the joint is no spare
  spare_of: { field: 'spare_of', ...free, max: 500 },
  // one place may be emptied while the other is filled
  'hands[0]': { field: 'hands', slot: 0, ...free, link: true },
  'hands[1]': { field: 'hands', slot: 1, ...free, link: true },
  gang: { field: 'gang', ...free, link: true, many: true, through: true },
  helpers: { field: 'helpers', ...free, link: true, many: true },
  boss: { field: 'boss', ...free },
  'left.heat': { field: 'sides.heat', item: 'left', ...free, max: 500 },
  'left.metal': { field: 'sides.metal', item: 'left', ...free, max: 500 },
  'right.heat': { field: 'sides.heat', item: 'right', ...free, max: 500 },
  'right.metal': { field: 'sides.metal', item: 'right', ...free, max: 500 },
  // only a joint that has something there keeps the item
  'old.heat': { field: 'sides.heat', item: 'old', ...free, only: 'update', max: 500 },
  'old.metal': { field: 'sides.metal', item: 'old', ...free, only: 'update', max: 500 },
}

it('the made-up types can be written', () => {
  const { types, problems } = compileRecords(ENTRY)
  expect(problems.filter(({ type }) => ['joint', 'piece', 'plan', 'hand'].includes(type))).toEqual(
    [],
  )
  expect(types.get('joint')?.ready).toBe(true)
})

describe('the number a record is found by', () => {
  type Part = readonly [path: string, place: number | undefined, optional: true | undefined]
  const numberOf = (view: ViewDefinition): readonly Part[] =>
    view.columns.flatMap(({ path, key, keyPlace, optional }): readonly Part[] =>
      key === undefined ? [] : [[path, keyPlace, optional]],
    )
  const WHOLE = [
    ['plan', 0, undefined],
    ['piece', 1, true],
    ['joint_no', 2, undefined],
  ]

  it('is told in its parts, whoever writes them and whether anything is written at all', () => {
    for (const role of ['writer', 'opener', 'fixer', 'looker'])
      expect([role, numberOf(jointsOf(ENTRY, [role]))]).toEqual([role, WHOLE])
    expect(numberOf(jointsOf(ENTRY, ['looker'], { isKept: true }))).toEqual(WHOLE)
  })

  it('has its parts in the order of the number, not of the columns', () => {
    const columns = ['joint_no', 'plan.zone', 'piece', 'plan']
    expect(numberOf(jointsOf(withJoints({ columns })))).toEqual([
      ['joint_no', 2, undefined],
      ['piece', 1, true],
      ['plan', 0, undefined],
    ])
  })

  it.each(['plan', 'piece', 'joint_no'])('is not told in part: without the column %s', (gone) => {
    const columns = ['plan', 'piece', 'joint_no', 'plan.zone', 'zone'].filter((one) => one !== gone)
    const view = jointsOf(withJoints({ columns }))
    expect(view.columns.map(({ path }) => path)).toEqual(columns)
    expect(JSON.stringify(view)).not.toMatch(/keyPlace|optional/)
    expect(numberOf(view)).toEqual([])
  })

  it('is not told in part either where one is closed to the person, as if it were no column', () => {
    const columns = JOINT_VIEW.columns.filter((column) => column !== 'piece')
    const closed = change(ENTRY, writerWith({ hidden_fields: { joint: ['piece'] } }))
    expect(jointsOf(closed).columns).toEqual(
      jointsOf(withJoints({ columns }, writerWith({ hidden_fields: { joint: ['piece'] } })))
        .columns,
    )
    expect(numberOf(jointsOf(closed))).toEqual([])
  })

  it('that the program counts by itself is never missing', () => {
    const counted = change(ENTRY, {
      at: ['record_types', 'joint', 'key'],
      set: ['plan', 'serial'],
    })
    expect(numberOf(jointsOf(counted))).toEqual([
      ['plan', 0, undefined],
      ['serial', 1, undefined],
    ])
  })
})

it('what a cell can say goes with the form of the answer: another name here is one more there', () => {
  // whoever opens plans too is told of every cell all that can be said of one
  const records = { ...RECORDS, plan: ['read', 'create'] }
  const whole = jointsOf(change(ENTRY, writerWith({ records })))
  const said = new Set(Object.values(writes(whole)).flatMap((one) => Object.keys(one)))
  expect({ form: ANSWER_FORM, said: [...said].toSorted() }).toEqual({
    form: 33,
    said: [
      ...['decimals', 'field', 'happened', 'item', 'key', 'link', 'many', 'max', 'min', 'only'],
      ...['opens', 'owner', 'pattern', 'required', 'shares', 'slot', 'through', 'within'],
    ],
  })
})

describe('a cell', () => {
  it('says what it takes, with the limits of its field', () => {
    expect(writes(jointsOf(ENTRY))).toEqual(CELLS)
  })

  it('of a day says that it was one on which something was done, only where the definition does', () => {
    const planned = change(ENTRY, {
      at: ['record_types', 'joint', 'fields', 'made_on', 'happened'],
      remove: true,
    })
    expect(writes(jointsOf(planned))).toEqual({ ...CELLS, made_on: { field: 'made_on', ...free } })
  })

  it('of a day in a group says it as well', () => {
    const grouped = change(ENTRY, {
      at: ['record_types', 'joint', 'field_groups', 'sides', 'fields', 'cut_on'],
      set: { type: 'date', happened: true, label: named('cut_on') },
    })
    expect(writes(jointsOf(grouped))).toMatchObject({
      'left.cut_on': { field: 'sides.cut_on', item: 'left', ...free, happened: true },
      'right.cut_on': { field: 'sides.cut_on', item: 'right', ...free, happened: true },
    })
  })

  it('is not typed into where nobody writes: a linked record, a file, what is worked out', () => {
    const shut = jointsOf(ENTRY).columns.filter(({ write }) => write === undefined)
    expect(shut.map(({ path }) => path)).toEqual([
      ...['plan.zone', 'hands[1].nick', 'photo', 'volume', 'serial', 'created_at'],
    ])
  })

  it('says when only a new joint takes it, or only one that is there', () => {
    const only = (what: 'create' | 'update'): object =>
      Object.fromEntries(Object.entries(CELLS).map(([path, one]) => [path, { ...one, only: what }]))
    expect(writes(jointsOf(ENTRY, ['opener']))).toEqual(
      without(only('create'), 'old.heat', 'old.metal'),
    )
    expect(writes(jointsOf(ENTRY, ['fixer']))).toEqual(without(only('update'), 'grade'))
    // a joint is opened by one role and changed by the other
    expect(writes(jointsOf(ENTRY, ['opener', 'fixer']))).toEqual(CELLS)
    expect(writes(jointsOf(ENTRY, ['looker']))).toEqual({})
  })

  it('of the firm is shut to whoever writes only their own: they do not give a joint away', () => {
    const rest = without(CELLS, 'firm')
    expect(writes(jointsOf(ENTRY, ['own_writer']))).toEqual(rest)
    // work given to a firm is not its own, so it opens joints for others and keeps none from changing hands
    expect(writes(jointsOf(ENTRY, ['helper']))).toEqual({
      ...rest,
      firm: { ...CELLS['firm'], only: 'create' },
    })
    expect(writes(jointsOf(ENTRY, ['own_writer', 'writer']))).toEqual(CELLS)
  })

  it('of the firm says whose the joint is, also where that opens it to nobody else', () => {
    const party_access = without(JOINT.party_access, 'shared')
    const set = { ...JOINT, party_access }
    const kept = writes(jointsOf(change(ENTRY, { at: ['record_types', 'joint'], set })))
    expect(kept).toEqual({ ...CELLS, firm: { field: 'firm', ...required, owner: true } })
  })

  it('of a firm says nothing of an owner where the type has none, also when it is the only one', () => {
    const set = without(JOINT, 'party_field')
    const columns = JOINT_VIEW.columns.filter((path) => path !== 'firm')
    const view = jointsOf(withJoints({ columns }, { at: ['record_types', 'joint'], set }))
    expect(writes(view)['tester']).toEqual(CELLS['tester'])
    expect(Object.values(writes(view)).filter(({ owner }) => owner !== undefined)).toEqual([])
  })

  it('of the second firm is chosen for a new joint, and not taken from one that is only theirs', () => {
    const party_access = without(JOINT.party_access, 'shared')
    const set = { ...without(JOINT, 'party_field'), party_access }
    const seconds = jointsOf(change(ENTRY, { at: ['record_types', 'joint'], set }), ['own_writer'])
    expect(writes(seconds)['tester']).toEqual({ ...CELLS['tester'], only: 'create' })
    expect(writes(seconds)['size']).toEqual(CELLS['size'])
  })

  it('of the second firm is not taken from a joint that is nobody’s own, which work is given to', () => {
    const set = without(JOINT, 'party_field')
    const given = change(ENTRY, { at: ['record_types', 'joint'], set })
    expect(writes(jointsOf(given, ['helper']))['tester']).toEqual({
      ...{ ...CELLS['tester'], only: 'create' },
    })
    expect(writes(jointsOf(given))['tester']).toEqual(CELLS['tester'])
  })

  it('of a link with numbered places is one place, never all of them', () => {
    const columns = [...JOINT_VIEW.columns, 'hands']
    expect(writes(jointsOf(withJoints({ columns })))).toEqual(CELLS)
  })

  it('is shut where the role only reads the field', () => {
    const closed = change(ENTRY, writerWith({ readonly_fields: { joint: ['size', 'sides.heat'] } }))
    const gone = ['size', 'left.heat', 'right.heat', 'old.heat']
    expect(Object.keys(writes(jointsOf(closed)))).toEqual(
      Object.keys(CELLS).filter((path) => !gone.includes(path)),
    )
  })

  it.each<[string, () => ViewDefinition]>([
    ['is only read', () => jointsOf(withJoints({ edit: 'none', new_row: undefined }))],
    ['is written in a form', () => jointsOf(withJoints({ edit: 'form', new_row: undefined }))],
    ['is in a project that is put away', () => jointsOf(ENTRY, ['writer'], { isKept: true })],
    ['belongs to the owner of the account', () => jointsOf(ENTRY, [], { accountOwner: true })],
    [
      'is of a type that cannot be written',
      () =>
        jointsOf(
          change(ENTRY, {
            at: ['record_types', 'joint', 'fields', 'joint_no', 'pattern'],
            set: '[',
          }),
        ),
    ],
  ])('of a table that %s is typed into nowhere, and no row is added', (_what, table) => {
    expect(writes(table())).toEqual({})
    expect(table()).not.toHaveProperty('create')
  })

  it('says which other links a list of records hangs on, only when they are seen', () => {
    const hidden = change(ENTRY, writerWith({ hidden_fields: { joint: ['plan'] } }))
    expect(writes(jointsOf(hidden))['piece']).not.toHaveProperty('within')
    const inner = change(ENTRY, writerWith({ hidden_fields: { joint: ['gang.share'] } }))
    expect(writes(jointsOf(inner))['gang']).not.toHaveProperty('through')
  })
})

describe('a new row', () => {
  const carry = [
    { path: 'firm' },
    { path: 'plan', with: ['piece', 'size'] },
    { path: 'zone' },
    { path: 'left.metal' },
  ]
  const preset = [
    { path: 'zone', value: 'north' },
    { path: 'is_spare', value: false },
  ]

  it('begins with what the definition says', () => {
    const { create, lists } = jointsOf(ENTRY)
    expect(create).toEqual({ label: named('joint'), ...{ carry, next: 'joint_no', preset } })
    expect(Object.keys(lists)).toEqual(['zones'])
  })

  it('is added only by whoever opens joints', () => {
    expect(jointsOf(ENTRY, ['opener']).create).toMatchObject({ carry, preset })
    for (const other of ['fixer', 'looker'])
      expect(jointsOf(ENTRY, [other])).not.toHaveProperty('create')
  })

  it('is the firm of whoever opens only their own, and nobody asks them for it', () => {
    const own = { path: 'firm', value: US, locked: true }
    expect(jointsOf(ENTRY, ['own_writer']).create).toMatchObject({
      carry: carry.slice(1),
      preset: [own, ...preset],
    })
    // beside a role that opens them for anybody it is only what the engine would write
    expect(jointsOf(ENTRY, ['own_writer', 'writer']).create).toMatchObject({
      ...{ carry, preset: [{ path: 'firm', value: US }, ...preset] },
    })
    expect(jointsOf(ENTRY, ['helper']).create).toMatchObject({ carry, preset })
  })

  it('counts no number on that the person does not write', () => {
    const view = { new_row: { next: 'spare_of' } }
    expect(jointsOf(withJoints(view)).create?.next).toBe('spare_of')
    for (const list of ['readonly_fields', 'hidden_fields']) {
      const shut = writerWith({ [list]: { joint: ['spare_of'] } })
      const { create } = jointsOf(withJoints(view, shut))
      expect(create).toMatchObject({ carry: [], preset })
      expect(create).not.toHaveProperty('next')
    }
  })

  it('is added where a link says more of its own, unless a new record needs it', () => {
    const at = ['record_types', 'joint', 'fields', 'gang']
    const need = { at, set: { ...JOINT.fields.gang, required: true } }
    expect(jointsOf(ENTRY)).toHaveProperty('create')
    expect(jointsOf(change(ENTRY, need))).not.toHaveProperty('create')
    // to whoever does not see what it says it is a link like any other: nothing tells them there is more
    const hidden = writerWith({ hidden_fields: { joint: ['gang.share'] } })
    expect(jointsOf(change(ENTRY, need, hidden))).toHaveProperty('create')
  })

  it('shows a default the person cannot change', () => {
    const shut = change(ENTRY, writerWith({ readonly_fields: { joint: ['zone'] } }))
    expect(jointsOf(shut).create).toMatchObject({
      carry: carry.filter(({ path }) => path !== 'zone'),
      preset: [{ path: 'zone', value: 'north', locked: true }, preset[1]],
    })
  })

  describe('where a rule fills something in', () => {
    const text = (name: string): object => ({ type: 'text', label: named(name) })
    const jointFields = ['record_types', 'joint', 'fields']
    const NORM = {
      ...{ label: named('norm'), module: 'jobs', key: ['norm_no'] },
      fields: {
        norm_no: { type: 'sequence', label: named('norm_no'), pattern: 'N-{0}' },
        ...{ zone: JOINT.fields.zone, size: JOINT.fields.size, metal: text('metal') },
      },
    }
    const rule = {
      ...{ id: 'by_zone', module: 'jobs', label: named('by_zone'), record_type: 'joint' },
      ...{ on: ['create', 'update:zone'], lookup: { table: 'norm', match: ['zone'] } },
      do: [
        { set: 'size', to: 'lookup.size', row: { size_rule: 'norm_no' } },
        { set: 'left.metal', to: 'lookup.metal', row: { 'left.metal_rule': 'norm_no' } },
      ],
    }
    const RULED = change(
      ENTRY,
      { at: ['record_types', 'norm'], set: NORM },
      { at: [...jointFields, 'size_rule'], set: text('size_rule') },
      {
        at: ['record_types', 'joint', 'field_groups', 'sides', 'fields', 'metal_rule'],
        set: text('metal_rule'),
      },
      { at: ['rules'], set: [rule] },
    )

    it('does not take that from the row before, and says that no filter gives it either', () => {
      expect(jointsOf(ENTRY).create).not.toHaveProperty('byRule')
      expect(jointsOf(RULED).create).toMatchObject({
        carry: [{ path: 'firm' }, { path: 'plan', with: ['piece'] }, { path: 'zone' }],
        ...{ preset, byRule: ['size', 'left.metal'] },
      })
    })

    it('gives it nothing of the linked record either: said, it would be the person’s, and no rule wrote there', () => {
      const from = (field: string): object => ({ field, from: field })
      const given = change(
        RULED,
        { at: ['record_types', 'plan', 'fields', 'size'], set: JOINT.fields.size },
        {
          at: ['views', 'joints', 'new_row', 'carry'],
          set: [{ field: 'plan', with: [from('size'), from('zone')] }],
        },
      )
      expect(jointsOf(given).create?.carry).toEqual([
        { path: 'plan', with: ['zone'], gives: [{ path: 'zone', from: 'zone' }] },
      ])
    })

    it('says nothing of it to whoever cannot write it, or does not see that there is a rule', () => {
      const shut = change(RULED, writerWith({ readonly_fields: { joint: ['size'] } }))
      expect(jointsOf(shut).create?.byRule).toEqual(['left.metal'])
      const hidden = writerWith({ hidden_fields: { joint: ['size_rule', 'sides.metal_rule'] } })
      expect(jointsOf(change(RULED, hidden))).toEqual(jointsOf(ENTRY))
    })
  })

  it('is empty where the table says nothing of it', () => {
    const { create } = jointsOf(withJoints({ new_row: undefined }))
    expect(create).toMatchObject({ carry: [], preset })
    expect(create).not.toHaveProperty('next')
  })

  it.each<[string, () => ViewDefinition]>([
    [
      'a table with a filter of its own',
      () => jointsOf(withJoints({ where: { field: 'is_spare', is: true }, new_row: undefined })),
    ],
    [
      'whoever sees a needed field and cannot write it',
      () => jointsOf(change(ENTRY, writerWith({ readonly_fields: { joint: ['joint_no'] } }))),
    ],
    [
      'whoever cannot write a needed field that is no column',
      () => jointsOf(change(ENTRY, writerWith({ readonly_fields: { joint: ['grade'] } }))),
    ],
    [
      'a type that needs a list of records no column has',
      () =>
        jointsOf(
          change(ENTRY, {
            at: ['record_types', 'joint', 'fields', 'mates'],
            set: { ...JOINT.fields.helpers, required: true },
          }),
        ),
    ],
    [
      'a table that has the numbered places of a needed link in one column',
      () =>
        jointsOf(
          withJoints({
            columns: [...JOINT_VIEW.columns.filter((one) => !one.startsWith('hands')), 'hands'],
          }),
        ),
    ],
  ])('is not added by %s', (_who, table) => {
    expect(table()).not.toHaveProperty('create')
    // the cells of the rows that are there are typed into all the same
    expect(Object.keys(writes(table())).length).toBeGreaterThan(10)
  })
})

const columnsBut = (...gone: string[]): readonly string[] =>
  JOINT_VIEW.columns.filter((column) => !gone.includes(column))

describe('what a new record needs and the view does not list', () => {
  const paths = ({ columns }: ViewDefinition): readonly string[] => columns.map(({ path }) => path)
  /** As written, without what only whoever opens joints has. */
  const WRITTEN = paths(jointsOf(ENTRY, ['looker']))
  const afterNumber = (...added: string[]): readonly string[] =>
    WRITTEN.toSpliced(WRITTEN.indexOf('joint_no') + 1, 0, ...added)
  const joint = (name: string, set: object): FixtureOp => ({
    at: ['record_types', 'joint', 'fields', name],
    set: { label: named(name), ...set },
  })

  it('is a column right after the number, like any other', () => {
    const view = jointsOf(ENTRY)
    expect(paths(view)).toEqual(afterNumber('grade'))
    expect(columnIn(view, 'grade')).toEqual({
      ...{ path: 'grade', label: named('grade'), name: named('grade'), type: 'text' },
      ...{ sort: true, filter: true, write: CELLS['grade'] },
    })
    // the answer is the one of a view that lists it there
    expect(view).toEqual(jointsOf(withJoints({ columns: afterNumber('grade') })))
  })

  it('is no column of whoever opens none: their table is as the view has it', () => {
    expect(WRITTEN).not.toContain('grade')
    for (const other of ['fixer', 'looker'])
      expect([other, paths(jointsOf(ENTRY, [other]))]).toEqual([other, WRITTEN])
    expect(paths(jointsOf(ENTRY, [], { accountOwner: true }))).toEqual(WRITTEN)
    expect(paths(jointsOf(ENTRY, ['writer'], { isKept: true }))).toEqual(WRITTEN)
    for (const opens of ['opener', 'own_writer', 'helper']) {
      const all = paths(jointsOf(ENTRY, [opens]))
      expect([opens, all[all.indexOf('joint_no') + 1]]).toEqual([opens, 'grade'])
    }
  })

  it.each<[string, JsonObject]>([
    [
      'has a filter of its own',
      withJoints({ where: { field: 'is_spare', is: true }, new_row: undefined }),
    ],
    [
      'needs a list of records too',
      change(ENTRY, joint('mates', { ...JOINT.fields.helpers, required: true })),
    ],
    ['is written in a form', withJoints({ edit: 'form', new_row: undefined })],
  ])('is no column of a table that %s: no row is added to it', (_what, definition) => {
    expect(paths(jointsOf(definition))).toEqual(WRITTEN)
  })

  it('has the list its cells choose from', () => {
    const set = { ...JOINT.fields.grade, type: 'choice', options: 'ends' }
    const chosen = change(ENTRY, joint('grade', set))
    expect(Object.keys(jointsOf(chosen).lists)).toEqual(['zones', 'ends'])
    expect(Object.keys(jointsOf(chosen, ['looker']).lists)).toEqual(['zones'])
  })

  it('is there once, also where the table is filtered and sorted by it', () => {
    const asked = withJoints({ filters: ['grade'], sort: ['grade'] })
    const [opens, reads] = [jointsOf(asked), jointsOf(asked, ['looker'])]
    expect(opens).toMatchObject({ filters: ['grade'], sort: [{ path: 'grade' }] })
    expect(opens).not.toHaveProperty('others')
    expect(paths(opens)).toEqual(afterNumber('grade'))
    expect(reads).toMatchObject({ filters: ['grade'], sort: [{ path: 'grade' }] })
    expect(reads.others?.map(({ path }) => path)).toEqual(['grade'])
  })

  it('completes the number when it is the part of it that was not listed', () => {
    const view = withJoints({ columns: columnsBut('joint_no') })
    const parts = (of: ViewDefinition): readonly unknown[] =>
      of.columns.flatMap(({ path, keyPlace }) => (keyPlace === undefined ? [] : [[path, keyPlace]]))
    expect(parts(jointsOf(view))).toEqual([
      ['plan', 0],
      ['piece', 1],
      ['joint_no', 2],
    ])
    expect(parts(jointsOf(view, ['looker']))).toEqual([])
  })

  it('stands first where the table shows no part of the number', () => {
    // a type that is known by one field, of which another is needed
    const type = { ...JOINT, key: ['serial'] }
    const definition = withJoints(
      { columns: columnsBut('serial'), new_row: undefined },
      { at: ['record_types', 'joint'], set: type },
    )
    expect(paths(jointsOf(definition))[0]).toBe('grade')
  })

  it('goes with its own group, and breaks no other', () => {
    const needed = change(ENTRY, {
      at: ['record_types', 'joint', 'field_groups', 'sides', 'fields', 'cut'],
      set: { type: 'text', required: true, label: named('cut') },
    })
    const view = { at: ['views', 'joints', 'columns'] }
    // the view lists the fields of the group one by one, without the needed one
    const listed = [...columnsBut('group:sides'), 'left.heat', 'left.metal', 'right.heat']
    const all = paths(jointsOf(change(needed, { ...view, set: listed })))
    expect(all.slice(all.indexOf('left.heat'))).toEqual([
      ...['left.heat', 'left.metal', 'left.cut', 'right.heat', 'right.cut'],
    ])
    const none = paths(jointsOf(change(needed, { ...view, set: columnsBut('group:sides') })))
    expect(none.slice(none.indexOf('joint_no'), none.indexOf('zone'))).toEqual([
      ...['joint_no', 'grade', 'left.cut', 'right.cut'],
    ])
  })
})

describe('what is closed', () => {
  const { fields } = JOINT
  type Name = Extract<keyof typeof fields, string>
  /** The definition as it would be written if the field did not exist. */
  const never = (name: Name, view: object, type: object = {}): ViewDefinition => {
    return jointsOf(
      withJoints(view, {
        at: ['record_types', 'joint'],
        set: { ...JOINT, fields: without(fields, name), ...type },
      }),
    )
  }
  const closing = (list: string, name: string): ViewDefinition =>
    jointsOf(change(ENTRY, writerWith({ [list]: { joint: [name] } })))

  it.each<[string, Name, object, readonly string[]]>([
    [
      'a field that comes along',
      'zone',
      {
        columns: columnsBut('zone'),
        new_row: { ...JOINT_VIEW.new_row, carry: JOINT_VIEW.new_row.carry.toSpliced(2, 1) },
      },
      // the plan has one of the same name
      [],
    ],
    [
      'a field that goes with a link',
      'size',
      {
        columns: columnsBut('size', 'volume'),
        new_row: {
          ...JOINT_VIEW.new_row,
          carry: JOINT_VIEW.new_row.carry.with(1, { field: 'plan', with: ['piece'] } as never),
        },
      },
      ['size', '0.125'],
    ],
    ['a needed field that is no column', 'grade', {}, ['grade']],
    ['a field of its own', 'span', { columns: columnsBut('span') }, ['span']],
    [
      'a day on which something was done',
      'made_on',
      { columns: columnsBut('made_on') },
      ['made_on', 'happened'],
    ],
  ])('%s is told by nothing', (_what, name, view, names) => {
    // of what is worked out from the size there is nothing either
    const type = name === 'size' ? { fields: without(fields, 'size', 'volume') } : {}
    const answer = JSON.stringify(closing('hidden_fields', name))
    expect(answer).toBe(JSON.stringify(never(name, view, type)))
    expect(names.filter((one) => answer.includes(one))).toEqual([])
  })

  it('the number and its links: what hangs on them goes, and nothing says that it did', () => {
    const answer = closing('hidden_fields', 'plan')
    const text = JSON.stringify(answer)
    expect(text).not.toContain('plan')
    expect(answer.create?.carry).toEqual([
      { path: 'firm' },
      { path: 'zone' },
      { path: 'left.metal' },
    ])
  })

  it('a role that reads nothing past the links types the same', () => {
    const { joint } = RECORDS
    const alone = change(ENTRY, { at: ['roles', 'writer'], set: role({ records: { joint } }) })
    expect(Object.keys(writes(jointsOf(alone)))).toEqual(Object.keys(CELLS))
  })
})
