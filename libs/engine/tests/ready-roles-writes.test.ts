// What the eleven ready roles type into the weld log (decision 0024, 6-3a). The lists are written by hand from the
// packages and from decision 0014 §6 and §7, never made by the code: when the packages change, they are changed by hand
// with them. What the packages do not say yet (`describe`, `new_row`) is added here as decision 0024 writes it.
import { validateDefinition } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { compileAccess, compileRecords, effectiveAccess, viewDefinition } from '../src/index.ts'
import type { ViewDefinition } from '../src/index.ts'
import { change, person, readRealDefinition } from './support.ts'

const definition = change(
  readRealDefinition(),
  { at: ['record_types', 'welder', 'describe'], set: ['name', 'company', 'status'] },
  {
    at: ['views', 'weld_log_grid', 'new_row'],
    set: {
      carry: [
        'company',
        {
          field: 'iso',
          with: [
            ...['line', 'area', 'spool', 'piping_class', 'fluid_code', 'size_inch', 'thickness_mm'],
          ],
        },
        ...['location', 'weld_type'],
      ],
      next: 'weld_no',
    },
  },
)
const compiled = compileAccess(definition)
const models = compileRecords(definition)
const tableOf = (view: string, ...roles: string[]): ViewDefinition | null =>
  viewDefinition(effectiveAccess(compiled, person(roles)), view, { models })?.view ?? null

const words = (text: string): readonly string[] => text.split(' ')
const each = (items: string, fields: string): readonly string[] =>
  words(items).flatMap((item) => words(fields).map((field) => `${item}.${field}`))

/** In the order of the columns; the results come from the reports, and the state from the steps. */
const WELD: readonly string[] = [
  ...words('company area line iso spool weld_no weld_type location size_inch thickness_mm'),
  ...words('piping_class fluid_code'),
  ...each('side_1 side_2', 'heat_no item_code material_grade material_type'),
  ...words('fitup_date weld_date wps welders[0] welders[1] welders[2] welders[3] vt_result'),
  ...each('pt rt paut pmi ferrite pwht ht', 'requirement_percent'),
  ...words('rt_category test_package noi_no noi_date noi_result cancel_flag cancel_reason'),
]
const but = (...gone: string[]): readonly string[] => WELD.filter((path) => !gone.includes(path))

interface Typed {
  readonly cells: readonly string[]
  /** Only welds that are there: the role opens none. */
  readonly only?: 'update'
}
// the category of a weld is for the quality and the welding engineer, taking one out for the quality and the
// construction engineer (`editable_by`)
const TYPED: Readonly<Record<string, Typed | null>> = {
  project_manager: { cells: but('rt_category', 'cancel_flag') },
  qc_engineer: { cells: WELD },
  qc_inspector: { cells: but('rt_category', 'cancel_flag') },
  welding_engineer: { cells: but('cancel_flag'), only: 'update' },
  construction_engineer: { cells: but('rt_category') },
  // its own welds, which it gives to nobody else
  subcon_quality: { cells: but('company', 'rt_category', 'cancel_flag'), only: 'update' },
  client_qc: { cells: [] },
  third_party: { cells: [] },
  read_only: { cells: [] },
  ndt_contractor: { cells: [] },
  client_commissioning: null,
}
const OPENS = ['project_manager', 'qc_engineer', 'qc_inspector', 'construction_engineer']

describe('the weld log of the ready roles', () => {
  it('is written down for every role, on packages that are valid with what is added', () => {
    expect(Object.keys(TYPED).sort()).toEqual(Object.keys(definition['roles'] as object).sort())
    expect(validateDefinition(definition)).toEqual([])
  })

  it.each(Object.entries(TYPED))('%s types into these cells', (role, typed) => {
    const table = tableOf('weld_log_grid', role)
    const cells = table?.columns.filter(({ write }) => write !== undefined) ?? null
    expect(cells?.map(({ path }) => path) ?? null).toEqual(typed?.cells ?? null)
    const only = new Set(cells?.map(({ write }) => write?.only))
    expect([...only]).toEqual((typed?.cells.length ?? 0) === 0 ? [] : [typed?.only])
  })

  it.each(Object.keys(TYPED))('%s adds a weld, or does not', (role) => {
    const create = tableOf('weld_log_grid', role)?.create
    if (!OPENS.includes(role)) {
      expect(create).toBeUndefined()
      return
    }
    const byRole = { path: 'rt_category', value: 'process' }
    expect(create).toEqual({
      carry: [
        { path: 'company' },
        {
          path: 'iso',
          with: words('line area spool piping_class fluid_code size_inch thickness_mm'),
        },
        ...[{ path: 'location' }, { path: 'weld_type' }],
      ],
      next: 'weld_no',
      preset: [role === 'qc_engineer' ? byRole : { ...byRole, locked: true }],
      missing: [],
    })
  })

  it('says what the page has to know of the cells that hang on each other', () => {
    const table = tableOf('weld_log_grid', 'qc_engineer')
    const write = (path: string): unknown =>
      table?.columns.find((column) => column.path === path)?.write
    expect(write('spool')).toEqual({
      ...{ field: 'spool', required: false, link: true, key: true, within: ['iso'] },
    })
    expect(write('welders[1]')).toEqual({
      ...{ field: 'welders', slot: 1, required: false, link: true },
    })
    expect(write('side_1.heat_no')).toEqual({
      ...{ field: 'sides.heat_no', item: 'side_1', required: false, max: 500 },
    })
    expect(write('rt.requirement_percent')).toEqual({
      ...{ field: 'ndt.requirement_percent', item: 'rt', required: false, min: 0, max: 100 },
    })
  })
})

describe('the other tables', () => {
  it('ask beside the row for what no column holds, and only where one box can', () => {
    const certificate = tableOf('qualification_grid', 'welding_engineer')?.create
    expect(certificate?.missing.map(({ path, type }) => [path, type])).toEqual([
      ['cert_date', 'date'],
    ])
    expect(certificate?.missing[0]?.write).toEqual({ field: 'cert_date', required: true })
    // a request needs its welds: a list is chosen in the form of İş 7
    const requests = tableOf('ndt_requests_grid', 'qc_engineer')
    expect(requests).not.toHaveProperty('create')
    expect(requests?.columns.some(({ write }) => write !== undefined)).toBe(true)
  })

  it('let nobody add an isometric or a spool who may not open one', () => {
    const adds = (view: string): readonly string[] =>
      Object.keys(TYPED).filter((role) => tableOf(view, role)?.create !== undefined)
    expect(adds('iso_grid')).toEqual(['project_manager', 'construction_engineer'])
    expect(adds('spool_grid')).toEqual(['project_manager', 'construction_engineer'])
    // welds to be fitted up are chosen by a filter of the table
    expect(adds('fitup_submit_grid')).toEqual([])
  })

  it('say of the owner of a WPS that others see it with some of them', () => {
    const owner = tableOf('wps_grid', 'welding_engineer')?.columns.find(
      ({ path }) => path === 'owner',
    )
    expect(owner?.write).toEqual({ field: 'owner', required: true, key: true, shares: true })
  })
})
