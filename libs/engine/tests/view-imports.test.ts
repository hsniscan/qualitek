// What a table says of uploading a file (decision 0034 §1, §6): its entries, what this person may do with them and the
// columns the table does not show. The entries of the ready roles are written by hand from the packages.
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import {
  compileAccess,
  compileRecords,
  effectiveAccess,
  importingAccess,
  viewDefinition,
} from '../src/index.ts'
import type { Permit, ViewDefinition } from '../src/index.ts'
import { ENTRY, jointsOf, RECORDS, withJoints } from './entry-fixture.ts'
import { change, person, readRealDefinition, role } from './support.ts'
import { named } from './view-fixture.ts'

const NUMBER = ['plan', 'piece', 'joint_no']
const file = (id: string, more: object = {}): FixtureOp => ({
  at: ['imports', id],
  set: {
    ...{ label: named(id), module: 'jobs', record_type: 'joint', mode: 'upsert', match: NUMBER },
    columns: { PLAN: 'plan', PIECE: 'piece', NO: 'joint_no' },
    ...more,
  },
})
const FILLED = {
  ...{ PLAN: 'plan', PIECE: 'piece', NO: 'joint_no', SIZE: 'size', ZONE: 'zone' },
  ...{ 'HAND 2': 'hands[1]', 'HEAT L': 'left.heat', GRADE: 'grade' },
}
const importer = (id: string, ...actions: string[]): FixtureOp => ({
  at: ['roles', id],
  set: role({ records: { ...RECORDS, joint: ['read', 'import', ...actions] } }),
})
const SHOWN = [...NUMBER, 'firm', 'size', 'hands[0]']
const table = (...ops: FixtureOp[]): JsonObject =>
  withJoints(
    { imports: ['whole'], columns: SHOWN, new_row: undefined },
    file('whole', { columns: FILLED }),
    importer('loader', 'create', 'update'),
    ...ops,
  )
const importsOf = (definition: JsonObject, ...roles: string[]): ViewDefinition['imports'] =>
  jointsOf(definition, roles).imports

describe('the entries of a table', () => {
  it('are told as they are written, in the order of the view', () => {
    const definition = withJoints(
      { imports: ['second', 'counted', 'sent', 'loose', 'whole', 'not_there', 'of_plans'] },
      file('whole', { columns: FILLED }),
      file('second', { mode: 'update' }),
      file('counted', { match: ['serial'], columns: { SERIAL: 'serial' } }),
      file('sent', { submit_step: { workflow: 'w', step: 's' } }),
      file('loose', { mode: 'insert', match: undefined }),
      file('of_plans', { record_type: 'plan', match: ['zone'], columns: { ZONE: 'zone' } }),
      importer('loader', 'create', 'update'),
    )
    const three = { PLAN: 'plan', PIECE: 'piece', NO: 'joint_no' }
    const plain = { match: NUMBER, columns: three, submits: false, isNumbered: false }
    expect(importsOf(definition, 'loader')?.entries).toEqual([
      { ...plain, id: 'second', label: named('second'), mode: 'update' },
      {
        ...{ ...plain, id: 'counted', label: named('counted'), mode: 'upsert' },
        ...{ match: ['serial'], columns: { SERIAL: 'serial' }, isNumbered: true },
      },
      {
        ...{ ...plain, id: 'sent', label: named('sent'), mode: 'upsert', submits: true },
        isFromBefore: true,
      },
      { ...plain, id: 'loose', label: named('loose'), mode: 'insert', match: [] },
      {
        ...{ ...plain, id: 'whole', label: named('whole'), mode: 'upsert', columns: FILLED },
        isFromBefore: true,
      },
    ])
  })

  it('are none in a table without one, and in a project that is kept', () => {
    expect(importsOf(change(ENTRY, importer('loader', 'create')), 'loader')).toBeNull()
    expect(importsOf(table(), 'loader')).not.toBeNull()
    expect(jointsOf(table(), ['loader'], { isKept: true }).imports).toBeNull()
  })
})

describe('the rights', () => {
  it.each<[string, readonly string[], object | null]>([
    ['both in one role', ['loader'], { canCreate: true, canUpdate: true }],
    ['only to change', ['mender'], { canCreate: false, canUpdate: true }],
    ['neither beside the import', ['bare'], { canCreate: false, canUpdate: false }],
    // two roles that have half of it each do not make one that has both
    ['the import of one role and the change of another', ['bare', 'fixer'], { canUpdate: false }],
    ['no import', ['writer'], null],
  ])('%s', (_name, roles, rights) => {
    const definition = table(importer('mender', 'update'), importer('bare'))
    const imports = importsOf(definition, ...roles)
    if (rights === null) expect(imports).toBeNull()
    else expect(imports?.rights).toMatchObject(rights)
  })
})

describe('the columns the table does not show', () => {
  it('are told as those it shows are, with their options', () => {
    const whole = jointsOf(withJoints({}, importer('loader', 'create', 'update')), ['loader'])
    const { imports, columns, lists } = jointsOf(table(), ['loader'])
    // what a new record needs is a column already
    expect(columns.map(({ path }) => path)).toContain('grade')
    expect(imports?.others.map(({ path }) => path)).toEqual(['zone', 'hands[1]', 'left.heat'])
    for (const other of imports?.others ?? []) {
      expect(other).toEqual(whole.columns.find(({ path }) => path === other.path))
      expect(other.write).toBeDefined()
    }
    expect(lists['zones']).toEqual(whole.lists['zones'])
  })

  it('leave the rest of the answer as it was', () => {
    const none = { at: ['views', 'joints', 'imports'], set: [] }
    const { lists, ...rest } = jointsOf(table(), ['loader'])
    const { lists: before, ...same } = jointsOf(table(none), ['loader'])
    expect(same.imports).toBeNull()
    // and that a text of a file may stand in the records (marks.ts)
    expect(rest.texts).toBe(true)
    expect({ ...rest, imports: null, texts: undefined }).toEqual(same)
    expect(lists).toMatchObject(before)
  })

  it('are not told twice when the table shows them hidden, or as one that was added', () => {
    const at = ['record_types', 'joint', 'fields', 'c_1']
    const set = { type: 'text', label: named('added'), custom: true }
    const heading = file('whole', { columns: { ...FILLED, ADDED: 'c_1' } })
    const beside = importsOf(table({ at, set }, heading), 'loader')
    expect(beside?.others.map(({ path }) => path)).toContain('c_1')
    const layout = { id: '0123456789ab', order: [], hidden: ['c_1'] }
    const columns = { at: ['views', 'joints', 'columns'], set: [...SHOWN, 'c_1'] }
    const arranged = { at: ['views', 'joints', 'layout'], set: layout }
    const view = jointsOf(table({ at, set }, heading, columns, arranged), ['loader'])
    expect(view.columns.find(({ path }) => path === 'c_1')).toMatchObject({ hidden: true })
    expect(view.imports?.others.map(({ path }) => path)).not.toContain('c_1')
    expect(view.imports?.entries[0]?.columns).toMatchObject({ ADDED: 'c_1' })
  })
})

describe('what a file may open besides', () => {
  const OPENS = ['plan', 'piece', 'hands']
  const every = { plan: ['read', 'create'], piece: ['read', 'create'], hand: ['read', 'create'] }
  const opener = (more: object = {}, hidden: object = {}): FixtureOp => ({
    at: ['roles', 'loader'],
    set: role({
      records: { ...every, joint: ['read', 'import', 'create', 'update'], ...more },
      hidden_fields: hidden,
    }),
  })
  const opensOf = (open: readonly string[], ...ops: FixtureOp[]): unknown =>
    importsOf(
      table(
        file('whole', { columns: FILLED, open }),
        { at: ['record_types', 'joint', 'describe'], set: ['size', 'made_on'] },
        { at: ['record_types', 'plan', 'fields', 'sheet'], set: { type: 'text', required: true } },
        opener(),
        ...ops,
      ),
      'loader',
    )?.entries[0]?.open
  const plan = {
    ...{ path: 'plan', type: 'plan', label: named('plan') },
    ...{ key: [{ field: 'plan_no', from: null }], values: [] },
    // the choice and the company of a plan are said by no row; the one a new plan cannot do without is asked
    asks: [{ field: 'sheet', label: {} }],
  }
  const piece = {
    ...{ path: 'piece', type: 'piece', label: named('piece'), values: [], asks: [] },
    key: [
      { field: 'plan', from: 'plan' },
      { field: 'piece_no', from: null },
    ],
  }
  const firm = { field: 'firm', label: named('firm'), from: 'firm', isOwner: true }
  const hands = {
    ...{ path: 'hands', type: 'hand', label: named('hand'), asks: [] },
    ...{ key: [{ field: 'hand_no', from: null }], values: [firm] },
  }

  it('is told link by link, with where a row says the rest of it', () => {
    expect(opensOf(OPENS)).toEqual({ day: 'made_on', links: [plan, piece, hands] })
    expect(opensOf([])).toBeUndefined()
    expect(opensOf(['zone', 'no_such'])).toBeUndefined()
  })

  it('tells a definition from before it could be said from a person without the right', () => {
    const entryOf = (more: object, ...ops: FixtureOp[]): unknown =>
      importsOf(table(file('whole', { columns: FILLED, ...more }), opener(), ...ops), 'loader')
        ?.entries[0]
    expect(entryOf({})).toMatchObject({ isFromBefore: true })
    expect(entryOf({ open: [] })).not.toHaveProperty('isFromBefore')
    // the right is what is missing: nothing is said of the project
    const closed = entryOf({ open: ['hands'] }, opener({ hand: [] }))
    expect(closed).not.toHaveProperty('open')
    expect(closed).not.toHaveProperty('isFromBefore')
    // it adds no record, and has nothing to open
    expect(entryOf({ mode: 'update' })).not.toHaveProperty('isFromBefore')
  })

  it('does not name a link, a type, a source or a day that is closed', () => {
    const joint = (...paths: string[]): FixtureOp => opener({}, { joint: paths })
    expect(opensOf(OPENS, joint('hands', 'made_on'))).toEqual({ day: null, links: [plan, piece] })
    expect(opensOf(OPENS, opener({ hand: [] }))).toEqual({
      ...{ day: 'made_on', links: [plan, piece] },
    })
    expect(opensOf(OPENS, joint('firm'))).toEqual({
      ...{ day: 'made_on', links: [plan, piece, { ...hands, values: [] }] },
    })
    // a new one that cannot be put on its plan is not told as one without a plan
    expect(opensOf(['piece'], joint('plan'))).toBeUndefined()
    expect(opensOf(['hands'], joint('hands'))).toBeUndefined()
  })

  it('names no value the person may not write', () => {
    expect(opensOf(OPENS, opener({ plan: ['read'], hand: ['read'] }))).toEqual({
      day: 'made_on',
      links: [{ ...plan, asks: [] }, piece, { ...hands, values: [] }],
    })
    expect(opensOf(['hands'], opener({}, { hand: ['firm'] }))).toEqual({
      ...{ day: 'made_on', links: [{ ...hands, values: [] }] },
    })
  })

  it('takes no value from one of two links that both lead there', () => {
    const second = { type: 'link', to: 'plan', label: named('second') }
    const at = ['record_types', 'joint', 'fields', 'other_plan']
    expect(opensOf(['piece'], { at, set: second })).toBeUndefined()
    expect(
      opensOf(['piece'], { at, set: second }, opener({}, { joint: ['other_plan'] })),
    ).toMatchObject({ links: [piece] })
  })
})

describe('the ready packages', () => {
  const definition = readRealDefinition()
  const [compiled, models] = [compileAccess(definition), compileRecords(definition)]
  const told = (view: string, ...roles: string[]): ViewDefinition['imports'] =>
    viewDefinition(effectiveAccess(compiled, person(roles)), view, { models })?.view.imports ?? null
  const LOG = ['weld_log_import', 'subcon_weld_update']

  it.each<[string, readonly boolean[] | null]>([
    ['project_manager', [true, true]],
    ['qc_engineer', [true, true]],
    ['construction_engineer', [true, true]],
    // it opens no weld
    ['subcon_quality', [false, true]],
    // whoever answers for the weld log of a whole project uploads it (decision 0034 §6)
    ['welding_engineer', [true, true]],
    ['qc_inspector', null],
    ['client_qc', null],
    ['third_party', null],
    ['read_only', null],
    ['ndt_contractor', null],
  ])('of the weld log to %s', (role, rights) => {
    const imports = told('weld_log_grid', role)
    expect(imports?.entries.map(({ id }) => id) ?? null).toEqual(rights === null ? null : LOG)
    expect(imports && [imports.rights.canCreate, imports.rights.canUpdate]).toEqual(rights)
    // the table shows the day of the VT and what it said; a file brings its report as well
    expect(imports?.others.map(({ path }) => path) ?? null).toEqual(
      rights === null ? null : ['vt_report_no'],
    )
  })

  // what they bring there waits for the yes of the main contractor (decision 0034 §7)
  it('of the weld log take the NDT results of a subcontractor, who still writes none of them', () => {
    const access = effectiveAccess(compiled, person(['subcon_quality']))
    const view = viewDefinition(access, 'weld_log_grid', { models })?.view
    const entry = view?.imports?.entries.find(({ id }) => id === 'subcon_weld_update')
    const results = Object.entries(entry?.columns ?? {})
      .filter(([, path]) => path.includes('.'))
      .filter(([, path]) => !path.startsWith('side_'))
    expect(results).toHaveLength(48)
    expect(entry?.columns).toMatchObject({
      'RT RESULT': 'rt.result',
      'PWHT REPORT NO': 'pwht.report',
    })
    const columns = new Map(view?.columns.map((column) => [column.path, column]))
    for (const [heading, path] of results) {
      expect(columns.get(path), heading).toBeDefined()
      expect(columns.get(path), heading).not.toHaveProperty('write')
      expect(columns.get(path)?.load, heading).toMatchObject({ only: 'update' })
    }
  })

  // decision 0034 §7, 237: only for whoever has to ask are they one answer
  it('of the weld log say what is decided together to whoever has to ask for it', () => {
    const columns = (role: string): readonly (readonly [string, unknown])[] => {
      const access = effectiveAccess(compiled, person([role]))
      const view = viewDefinition(access, 'weld_log_grid', { models })?.view
      return [...(view?.columns ?? []), ...(view?.imports?.others ?? [])].flatMap(
        ({ path, together }) => (together === undefined ? [] : [[path, together] as const]),
      )
    }
    const all = ['vt_date', 'vt_report_no', 'vt_result']
    const asked = ['vt_date', 'vt_result', 'vt_report_no'].map((path) => [path, all])
    expect(columns('subcon_quality')).toEqual(asked)
    expect(columns('construction_engineer')).toEqual(asked)
    for (const role of ['qc_engineer', 'project_manager', 'qc_inspector', 'client_qc', 'read_only'])
      expect(columns(role), role).toEqual([])
  })

  // decision 0034 §1 and decision 0025 §3: the welding engineer adds to a list and changes nothing of it
  it.each<[string, readonly boolean[] | null]>([
    ['project_manager', [true, true]],
    ['construction_engineer', [true, true]],
    ['welding_engineer', [true, false]],
    ['qc_engineer', null],
    ['qc_inspector', null],
    ['subcon_quality', null],
    ['client_qc', null],
    ['client_commissioning', null],
    ['third_party', null],
    ['read_only', null],
    ['ndt_contractor', null],
  ])('of the lines, the isometrics and the spools to %s', (role, rights) => {
    for (const [view, id] of [
      ['line_grid', 'line_import'],
      ['iso_grid', 'isometric_import'],
      ['spool_grid', 'spool_import'],
    ] as const) {
      const imports = told(view, role)
      expect(imports?.entries.map((entry) => entry.id) ?? null, view).toEqual(rights && [id])
      expect(imports && [imports.rights.canCreate, imports.rights.canUpdate], view).toEqual(rights)
    }
  })

  it.each<[string, readonly boolean[] | null]>([
    ['project_manager', [true, true]],
    ['welding_engineer', [true, true]],
    ['construction_engineer', null],
    ['qc_engineer', null],
    ['qc_inspector', null],
    ['subcon_quality', null],
    ['client_qc', null],
    ['client_commissioning', null],
    ['third_party', null],
    ['read_only', null],
    ['ndt_contractor', null],
  ])('of the welders, the WPSs and the PQRs to %s', (role, rights) => {
    for (const [view, ids, others] of [
      // the button takes the first that opens records, and the second only from who opens none
      ['welder_grid', ['welder_import', 'welder_status_update'], []],
      ['wps_grid', ['wps_import'], ['piping_classes', 'filler_type']],
      ['pqr_grid', ['pqr_import'], []],
    ] as const) {
      const imports = told(view, role)
      expect(imports?.entries.map((entry) => entry.id) ?? null, view).toEqual(rights && ids)
      expect(imports && [imports.rights.canCreate, imports.rights.canUpdate], view).toEqual(rights)
      expect(imports?.others.map(({ path }) => path) ?? null, view).toEqual(rights && others)
    }
  })

  it('of the lists take what their table does not show, and open what their rows name', () => {
    const others = (view: string): unknown =>
      told(view, 'project_manager')?.others.map(({ path }) => path)
    expect(others('line_grid')).toEqual(['description'])
    expect(others('iso_grid')).toEqual(['fluid_code', 'piping_class', 'size_inch'])
    expect(others('spool_grid')).toEqual([])
    const links = (view: string): unknown =>
      told(view, 'project_manager')?.entries[0]?.open?.links.map(({ path, values, asks }) => [
        ...[path, values.map(({ field, from }) => [field, from]), asks.map(({ field }) => field)],
      ])
    expect(links('line_grid')).toBeUndefined()
    expect(links('iso_grid')).toEqual([['line', [], []]])
    expect(links('spool_grid')).toEqual([
      ['iso', [['fabrication_company', 'company']], ['revision']],
    ])
  })

  // written by hand from the packages: the table does not know which records those are (decision 0034 §4)
  it('open the lines, the isometrics, the spools and the welders of a weld log', () => {
    const both = (text: string): object => ({ tr: text, en: text })
    const owner = (field: string, label: object): object => ({
      ...{ field, label, from: 'company', isOwner: true },
    })
    const company = owner('company', { tr: 'Firma', en: 'Company' })
    const open = {
      day: 'weld_date',
      links: [
        {
          ...{ path: 'line', type: 'line', label: both('Line'), values: [], asks: [] },
          key: [{ field: 'line_no', from: null }],
        },
        {
          ...{ path: 'iso', type: 'isometric', label: both('Isometric') },
          key: [{ field: 'iso_no', from: null }],
          values: [
            { field: 'line', label: both('Line'), from: 'line' },
            owner('fabrication_company', both('Fabrication subcontractor (shop)')),
          ],
          asks: [{ field: 'revision', label: both('Revision') }],
        },
        {
          ...{ path: 'spool', type: 'spool', label: both('Spool'), values: [company], asks: [] },
          key: [
            { field: 'iso', from: 'iso' },
            { field: 'spool_no', from: null },
          ],
        },
        {
          ...{ path: 'welders', type: 'welder', label: both('Welder'), values: [company] },
          ...{ key: [{ field: 'welder_no', from: null }], asks: [] },
        },
      ],
    }
    for (const one of ['project_manager', 'welding_engineer'])
      expect(told('weld_log_grid', one)?.entries.map((entry) => entry.open)).toEqual([
        ...[open, undefined],
      ])
    // a subcontractor opens none of them: what is not written is not named either
    const links = told('weld_log_grid', 'subcon_quality')?.entries[0]?.open?.links ?? []
    expect(links.flatMap(({ values, asks }) => [...values, ...asks])).toEqual([])
    // a WPS or a PQR is never opened from a file (200)
    for (const view of ['punch_grid', 'welder_grid', 'ndt_rules_grid', 'wps_grid', 'pqr_grid'])
      for (const entry of told(view, 'project_manager')?.entries ?? [])
        expect(entry).not.toHaveProperty('open')
    // none of them is from before a file could open anything
    const lists = ['line_grid', 'iso_grid', 'spool_grid', 'wps_grid', 'pqr_grid']
    for (const view of ['weld_log_grid', 'punch_grid', 'welder_grid', 'ndt_rules_grid', ...lists])
      for (const entry of told(view, 'project_manager')?.entries ?? [])
        expect(entry).not.toHaveProperty('isFromBefore')
  })

  // no role takes away what another gives (decision 0014 §2), and none widens what another imports
  it('give two roles together what each of them uploads alone', () => {
    const types = [...compiled.types.keys()]
    const permits = (type: string, action: 'create' | 'update', roles: string[]): Permit[] => [
      ...(importingAccess(effectiveAccess(compiled, person(roles)), type).record(type, action)
        ?.permits ?? []),
    ]
    const within = (wide: Permit, one: Permit): boolean =>
      (wide.reach === 'all' || wide.role === one.role) &&
      [...one.writable].every((path) => wide.writable.has(path)) &&
      [...one.visible].every((path) => wide.visible.has(path))
    const ids = [...compiled.roles.keys()].sort()
    const pairs = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => [a, b]))
    expect(pairs).toHaveLength(55)
    let compared = 0
    for (const pair of pairs)
      for (const type of types)
        for (const action of ['create', 'update'] as const) {
          const alone = pair.flatMap((id) => permits(type, action, [id]))
          const both = permits(type, action, pair)
          const at = `${pair.join(' + ')}: ${action} ${type}`
          expect(
            alone.filter((one) => !both.some((wide) => within(wide, one))),
            `lost by ${at}`,
          ).toEqual([])
          for (const one of both) expect(alone, `more by ${at}`).toContainEqual(one)
          compared += alone.length
        }
    expect(compared).toBeGreaterThan(100)
  })

  it.each([
    ['project_manager', 'welding_engineer', true],
    ['subcon_quality', 'qc_inspector', false],
    ['subcon_quality', 'welding_engineer', true],
  ])('let %s who is also %s change welds by a file', (one, other, canCreate) => {
    const imports = told('weld_log_grid', one, other)
    expect(imports?.rights).toEqual({ canCreate, canUpdate: true })
  })

  it('say which entry sends its records on and which one the program numbers', () => {
    const marks = (view: string): unknown =>
      told(view, 'project_manager')?.entries.map(({ id, submits, isNumbered, match }) => [
        ...[id, submits, isNumbered, match.length],
      ])
    expect(marks('fitup_submit_grid')).toEqual([['fitup_import', true, false, 3]])
    expect(marks('ndt_rules_grid')).toEqual([['ndt_rule_import', false, true, 1]])
    expect(marks('punch_grid')).toEqual([['punch_import', false, false, 0]])
    expect(marks('welder_grid')).toEqual([
      ['welder_import', false, false, 1],
      ['welder_status_update', false, false, 1],
    ])
    expect(marks('wps_grid')).toEqual([['wps_import', false, false, 2]])
    expect(marks('pqr_grid')).toEqual([['pqr_import', false, false, 2]])
  })
})

describe('the link that stands in for another', () => {
  const told = (standIn: object, ...ops: FixtureOp[]): unknown =>
    importsOf(table(file('whole', { columns: FILLED, stand_in: standIn }), ...ops), 'loader')
      ?.entries[0]?.standIn

  it('is told as the entry has it, and left out where there is none', () => {
    expect(told({ plan: 'zone' })).toEqual({ plan: 'zone' })
    expect(told({})).toBeUndefined()
  })
  it('is told as a whole or not at all: the comparison takes no half of it', () => {
    expect(told({ plan: 'zone', piece: 'not_there' })).toBeUndefined()
  })
})
