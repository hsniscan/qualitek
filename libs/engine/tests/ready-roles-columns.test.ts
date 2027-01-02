// The columns the eleven ready roles get in the weld log (decision 0021, 6-1a), and those of the tables in which a role
// has closed fields. The lists are written by hand from the packages and from decision 0014 §6 and §7, never made by the
// code: when the packages change, they are changed by hand with them.
import { describe, expect, it } from 'vitest'
import { compileAccess, compileRecords, effectiveAccess, viewDefinition } from '../src/index.ts'
import type { ViewDefinition } from '../src/index.ts'
import { person, readRealDefinition } from './support.ts'

const definition = readRealDefinition()
const compiled = compileAccess(definition)
const tableOf = (view: string, ...roles: string[]): ViewDefinition | null =>
  viewDefinition(effectiveAccess(compiled, person(roles)), view)?.view ?? null
const pathsOf = (view: string, ...roles: string[]): readonly string[] | null =>
  tableOf(view, ...roles)?.columns.map(({ path }) => path) ?? null

const words = (text: string): readonly string[] => text.split(' ')
const each = (items: string, fields: string): readonly string[] =>
  words(items).flatMap((item) => words(fields).map((field) => `${item}.${field}`))

// the summary (rate, result) first, then by id
const PLAIN = 'group_rate result defect group_rule report report_date request'
const MEASURED = 'group_rate result defect defect_length_mm defect_type'

/** Everything the weld log has: 106 columns. */
const WHOLE = [
  ...words('company area line iso iso.revision spool weld_no weld_type location size_inch'),
  ...words('thickness_mm piping_class fluid_code'),
  ...each('side_1 side_2', 'heat_no item_code material_grade material_type'),
  ...words('fitup_date weld_date wps'),
  ...[0, 1, 2, 3].map((n) => `welders[${String(n)}]`),
  ...words('vt_rate vt_rule vt_date vt_result inspection_state'),
  ...each('mt_pt', `${PLAIN} technique`),
  ...each('rt', `${MEASURED} film_no group_rule report report_date request`),
  ...each('ut paut', `${MEASURED} group_rule report report_date request`),
  ...each('pmi ferrite pwht ht', PLAIN),
  ...words('rt_category test_package test_package.test_release_date test_package.test_date'),
  ...words('noi_no noi_date noi_result cancel_flag cancel_reason'),
]

/** What is needed to go and test a weld (karar 42), with what names it and whose it is. */
const OF_THE_NDT_COMPANY = [
  ...words('company area iso spool weld_no weld_type location size_inch thickness_mm'),
  ...words('piping_class side_1.material_grade side_2.material_grade'),
]

/** Without the module of the qualifications, or without a right to read one. */
const NO_QUALIFICATIONS = ['client_commissioning', 'ndt_contractor']

const WELD_LOG: Readonly<Record<string, readonly string[] | null>> = {
  project_manager: WHOLE,
  qc_engineer: WHOLE,
  qc_inspector: WHOLE,
  welding_engineer: WHOLE,
  construction_engineer: WHOLE,
  subcon_quality: WHOLE,
  client_qc: WHOLE,
  third_party: WHOLE,
  read_only: WHOLE,
  ndt_contractor: OF_THE_NDT_COMPANY,
  // reads welds without their module: there is no such table for it
  client_commissioning: null,
}

describe('the weld log of the ready roles', () => {
  it('is written down for every role', () => {
    expect(Object.keys(WELD_LOG).sort()).toEqual(Object.keys(definition['roles'] as object).sort())
    expect(WHOLE).toHaveLength(106)
  })

  it.each(Object.entries(WELD_LOG))('%s', (role, expected) => {
    expect(pathsOf('weld_log_grid', role)).toEqual(expected)
  })

  it('tells the company that tests nothing of what it does not see', () => {
    const text = JSON.stringify(tableOf('weld_log_grid', 'ndt_contractor'))
    const closed = [
      ...['welder', 'Welder', 'Root', 'Cap', 'wps', 'WPS', 'Test package', 'test_package', 'RT'],
      ...[
        'group_rate',
        'group_rule',
        'vt_rate',
        'vt_rule',
        'technique',
        'NDT',
        'acc_rej',
        'Accepted',
        'rt_categories',
        'Penalty',
      ],
      ...['heat_no', 'cancel', 'Cancel', 'Welded', 'inspection', 'fluid', 'Revision', 'later'],
    ]
    expect(closed.filter((word) => text.includes(word))).toEqual([])
    // and the words are in the table of somebody who sees it all
    const whole = JSON.stringify(tableOf('weld_log_grid', 'qc_engineer'))
    expect(closed.filter((word) => !whole.includes(word))).toEqual([])
    expect(tableOf('weld_log_grid', 'ndt_contractor')).toMatchObject({
      ...{ filters: ['company', 'area'], saved: [], sort: [{ path: 'iso' }, { path: 'weld_no' }] },
      waits: null,
    })
  })

  it('leaves 49 columns empty until the second phase, and offers to a filter what a file fills in', () => {
    const table = tableOf('weld_log_grid', 'qc_engineer')
    const later = table?.columns.filter((column) => column.later !== undefined) ?? []
    expect(later).toHaveLength(49)
    // what is gathered from the requests and reports is filled in from Excel until then (decision 0034 §5)
    const loaded = later.filter((column) => column.later === 'uploads')
    const loadsOf = (role: string): readonly string[] =>
      viewDefinition(effectiveAccess(compiled, person([role])), 'weld_log_grid', {
        models: compileRecords(definition),
      })?.view.columns.flatMap(({ path, load, write }) =>
        load === undefined || write !== undefined ? [] : [path],
      ) ?? []
    expect(loaded).toHaveLength(48)
    expect(loaded.every(({ filter }) => filter)).toBe(true)
    expect(loadsOf('qc_engineer')).toEqual(loaded.map(({ path }) => path))
    expect(later.filter(({ later: part, filter }) => part !== 'uploads' && filter)).toEqual([])
    // whoever may not upload them by themselves asks for them in a file (decision 0034 §7)
    for (const role of ['subcon_quality', 'construction_engineer'])
      expect(loadsOf(role), role).toEqual(loaded.map(({ path }) => path))
    for (const role of ['qc_inspector', 'client_qc', 'third_party', 'read_only', 'ndt_contractor'])
      expect(loadsOf(role), role).toEqual([])
    expect(table?.filters).toEqual(['company', 'area', 'weld_date', 'test_package', 'welders'])
    // "Waiting for RT" goes by the results that were uploaded: until the reports come there are no others
    expect(table?.saved.map(({ label }) => label['tr'])).toEqual([
      ...[
        'RT bekleyenler',
        'Welded',
        'Kuralı olmayan kaynaklar',
        'Raporu eksik',
        'Yüklenen retler',
      ],
    ])
    expect(table?.saved.filter(({ uploads }) => uploads).map(({ label }) => label['tr'])).toEqual([
      ...['Raporu eksik', 'Yüklenen retler'],
    ])
  })

  it('has the welders under "Root" and "Cap", two under each', () => {
    const places = tableOf('weld_log_grid', 'qc_engineer')?.columns.filter(({ path }) =>
      path.startsWith('welders['),
    )
    expect(
      places?.map(({ top, label }) => `${top?.label['tr'] ?? ''}/${label['tr'] ?? ''}`),
    ).toEqual(['Root/Welder 1', 'Root/Welder 2', 'Cap/Welder 1', 'Cap/Welder 2'])
    expect(new Set(places?.map(({ top }) => top?.id)).size).toBe(2)
  })
})

// The key of a weld is the isometric, the spool and the number; a weld may have no spool (packages/piping/weld_log.json).
describe('the number of a weld', () => {
  const partsOf = (view: string, role: string): readonly unknown[] | null =>
    tableOf(view, role)?.columns.flatMap(({ path, key, keyPlace, optional = false }) =>
      key === undefined ? [] : [{ path, keyPlace, optional }],
    ) ?? null
  const WELD_NUMBER = [
    { path: 'iso', keyPlace: 0, optional: false },
    { path: 'spool', keyPlace: 1, optional: true },
    { path: 'weld_no', keyPlace: 2, optional: false },
  ]

  it.each(Object.entries(WELD_LOG))('is told to %s, who may not write it', (role, columns) => {
    expect(partsOf('weld_log_grid', role)).toEqual(columns === null ? null : WELD_NUMBER)
  })

  it('stands beside those of the other lists that are pasted before it', () => {
    expect(partsOf('iso_grid', 'project_manager')).toEqual([
      { path: 'iso_no', keyPlace: 0, optional: false },
    ])
    expect(partsOf('spool_grid', 'project_manager')).toEqual([
      { path: 'iso', keyPlace: 0, optional: false },
      { path: 'spool_no', keyPlace: 1, optional: false },
    ])
    expect(partsOf('ndt_rules_grid', 'qc_engineer')).toEqual([
      { path: 'rule_no', keyPlace: 0, optional: false },
    ])
  })
})

describe('the other tables with closed fields', () => {
  it('of a line keep how far it is from the subcontractor (karar 0014 §6)', () => {
    expect(pathsOf('line_grid', 'qc_engineer')).toEqual(
      words('line_no area weld_count progress_percent'),
    )
    expect(pathsOf('line_grid', 'subcon_quality')).toEqual(words('line_no area'))
  })

  it('of an isometric show the inspection company the drawing and no number (karar 65)', () => {
    expect(pathsOf('iso_grid', 'qc_engineer')).toEqual([
      ...words('iso_no revision line area fabrication_company erection_company uploaded_by'),
      ...words('draft_count weld_count matched_count unmatched_count iso_status drawing'),
    ])
    expect(pathsOf('iso_grid', 'third_party')).toEqual(
      words('iso_no revision area fabrication_company erection_company drawing'),
    )
    expect(tableOf('iso_grid', 'third_party')).toMatchObject({ filters: ['area'], lists: {} })
  })

  it('of a welder show it who it is and what for', () => {
    expect(pathsOf('welder_grid', 'third_party')).toEqual(
      words('welder_no name company status qualified_wps next_qualification_expiry'),
    )
  })
})

describe('a table that does not list all a new record needs', () => {
  const models = compileRecords(definition)
  const ROLES = Object.keys(WELD_LOG)
  /** Also in a project that is written in: `null` where the role has no such table. */
  const listsOf = (view: string, role: string, isKept: boolean): readonly string[] | null =>
    viewDefinition(
      effectiveAccess(compiled, person([role])),
      view,
      isKept ? {} : { models },
    )?.view.columns.map(({ path }) => path) ?? null
  const LISTED = [
    ...words('cert_no cert_date welder standard processes material_groups positions'),
    ...words('thickness_min_mm thickness_max_mm dia_min_inch dia_max_inch expiry_date status'),
  ]

  it('is not that of the certificates: everybody who reads them has their date after the number', () => {
    for (const role of ROLES) {
      const [open, kept] = [false, true].map((is) => listsOf('qualification_grid', role, is))
      const isThere = !NO_QUALIFICATIONS.includes(role)
      expect([role, open, kept]).toEqual([role, isThere ? LISTED : null, isThere ? LISTED : null])
    }
  })

  it('is none of the ready packages', () => {
    const views = Object.entries(definition['views'] as Record<string, { readonly type?: unknown }>)
    const grids = views.flatMap(([id, { type }]) => (type === 'grid' ? [id] : []))
    const changed = grids.filter((view) =>
      ROLES.some(
        (role) =>
          JSON.stringify(listsOf(view, role, false)) !== JSON.stringify(listsOf(view, role, true)),
      ),
    )
    expect(grids.length).toBeGreaterThan(15)
    expect(changed).toEqual([])
  })
})
