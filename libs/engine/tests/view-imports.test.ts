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
      { ...plain, id: 'sent', label: named('sent'), mode: 'upsert', submits: true },
      { ...plain, id: 'loose', label: named('loose'), mode: 'insert', match: [] },
      { ...plain, id: 'whole', label: named('whole'), mode: 'upsert', columns: FILLED },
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
    expect({ ...rest, imports: null }).toEqual(same)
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
    // the table shows what the VT said; a file brings its report and its day as well
    expect(imports?.others.map(({ path }) => path) ?? null).toEqual(
      rights === null ? null : ['vt_report_no', 'vt_date'],
    )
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
    expect(marks('welder_grid')).toEqual([['welder_status_update', false, false, 1]])
  })
})
