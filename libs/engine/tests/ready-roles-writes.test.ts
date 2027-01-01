// What the eleven ready roles type into the weld log (decision 0024, 6-3a). The lists are written by hand from the
// packages and from decision 0014 §6 and §7, never made by the code: when the packages change, they are changed by hand
// with them.
import { validateDefinition } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { compileAccess, compileRecords, effectiveAccess, viewDefinition } from '../src/index.ts'
import type { ViewDefinition } from '../src/index.ts'
import { change, person, readRealDefinition } from './support.ts'

const definition = readRealDefinition()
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
  ...words('fitup_date weld_date wps welders[0] welders[1] welders[2] welders[3]'),
  ...words('vt_rate vt_date vt_result'),
  ...each('mt_pt rt ut paut pmi ferrite pwht ht', 'group_rate'),
  ...words('rt_category test_package noi_no noi_date noi_result cancel_flag cancel_reason'),
]
const but = (...gone: string[]): readonly string[] => WELD.filter((path) => !gone.includes(path))
/** What the quality and the welding engineer alone write: the category of a weld and the rates of its inspections. */
const ENGINEERS = [
  ...['rt_category', 'vt_rate'],
  ...each('mt_pt rt ut paut pmi ferrite pwht ht', 'group_rate'),
]

interface Typed {
  readonly cells: readonly string[]
  /** Only welds that are there: the role opens none. */
  readonly only?: 'update'
}
// taking a weld out is for the quality and the construction engineer (`editable_by`, as ENGINEERS); the number of the
// rule a rate comes from is written by nobody (decision 0023 §4)
const TYPED: Readonly<Record<string, Typed | null>> = {
  project_manager: { cells: but(...ENGINEERS, 'cancel_flag') },
  qc_engineer: { cells: WELD },
  qc_inspector: { cells: but(...ENGINEERS, 'cancel_flag') },
  welding_engineer: { cells: but('cancel_flag') },
  construction_engineer: { cells: but(...ENGINEERS) },
  // its own welds, which it gives to nobody else
  subcon_quality: { cells: but('company', ...ENGINEERS, 'cancel_flag'), only: 'update' },
  client_qc: { cells: [] },
  third_party: { cells: [] },
  read_only: { cells: [] },
  ndt_contractor: { cells: [] },
  client_commissioning: null,
}
/** Who may delete a record there, and bring it back (decision 0023, NK-3 §5). */
const BIN: Readonly<Record<string, readonly string[]>> = {
  weld_log_grid: ['construction_engineer', 'project_manager', 'qc_engineer'],
  ndt_rules_grid: ['project_manager', 'qc_engineer'],
}
// the welding engineer uploads the log of the time before (decision 0025 §3, since piping 1.9.0)
const OPENS = [
  ...['project_manager', 'qc_engineer', 'qc_inspector', 'welding_engineer'],
  'construction_engineer',
]
/** Who types the rates of the rules, and so the defaults of a new weld. */
const RATES = ['qc_engineer', 'welding_engineer']

describe('the weld log of the ready roles', () => {
  it('is written down for every role, on packages that are valid', () => {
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
    const defaults = [
      { path: 'vt_rate', value: 100 },
      { path: 'rt_category', value: 'process' },
    ]
    expect(create).toEqual({
      label: { tr: 'Weld', en: 'Weld' },
      carry: [
        { path: 'company' },
        {
          path: 'iso',
          with: words('line area spool piping_class fluid_code size_inch thickness_mm'),
          // these two begin with those of the drawing (137): its class and its diameter are not every weld's
          gives: [
            { path: 'line', from: 'line' },
            { path: 'area', from: 'area' },
          ],
        },
        ...[{ path: 'location' }, { path: 'weld_type' }],
      ],
      next: 'weld_no',
      preset: RATES.includes(role) ? defaults : defaults.map((one) => ({ ...one, locked: true })),
      // the rates of the rules are typed by two engineers alone, and are nobody's before that
      ...(RATES.includes(role)
        ? { byRule: ['vt_rate', ...each('mt_pt rt ut paut pmi ferrite pwht ht', 'group_rate')] }
        : {}),
    })
  })

  it('says what the page has to know of the cells that hang on each other', () => {
    const table = tableOf('weld_log_grid', 'qc_engineer')
    const write = (path: string): unknown =>
      table?.columns.find((column) => column.path === path)?.write
    expect(write('spool')).toEqual({
      ...{ field: 'spool', required: false, link: true, key: true, within: ['iso'] },
      // since piping 1.5.2 this role may also open the one that is not there yet
      opens: expect.objectContaining({ type: 'spool', on: 'iso' }) as unknown,
    })
    expect(write('welders[1]')).toEqual({
      ...{ field: 'welders', slot: 1, required: false, link: true },
    })
    expect(write('side_1.heat_no')).toEqual({
      ...{ field: 'sides.heat_no', item: 'side_1', required: false, max: 500 },
    })
    // of a weld that is to be made next year the page warns; an inspection is asked for ahead of its day
    expect(write('weld_date')).toEqual({ field: 'weld_date', required: false, happened: true })
    expect(write('noi_date')).toEqual({ field: 'noi_date', required: false })
    expect(write('rt.group_rate')).toEqual({
      ...{ field: 'ndt.group_rate', item: 'rt', required: false, min: 0, max: 100 },
    })
  })
})

describe('the packages', () => {
  const types = definition['record_types'] as Record<string, JsonObject>

  it('tell two welders apart by their name, company and state', () => {
    expect(types['welder']?.['describe']).toEqual(['name', 'company', 'status'])
  })

  it('tell two isometrics apart by their revision, two spools by their company', () => {
    expect(types['isometric']?.['describe']).toEqual(['revision'])
    expect(types['spool']?.['describe']).toEqual(['company'])
  })

  it('tell two welds apart by their type, diameter and day', () => {
    expect(types['weld']?.['describe']).toEqual(['weld_type', 'size_inch', 'weld_date'])
  })

  it('take every diameter in thousandths of an inch: 1/8 is 0.125', () => {
    const inches = Object.entries(types).flatMap(([type, { fields }]) =>
      Object.entries(fields as Record<string, JsonObject>)
        .filter(([, field]) => field['type'] === 'number' && field['unit'] === 'in')
        .map(([name, field]) => [`${type}.${name}`, field['decimals']]),
    )
    const names = [
      ...['isometric.size_inch', 'iso_weld_draft.size_inch', 'weld.size_inch'],
      ...each('ndt_rule', 'size_min size_max'),
      ...each('wps qualification', 'dia_min_inch dia_max_inch'),
      ...['pqr.dia_tested_inch', 'wpqt_request.diameter_inch'],
    ]
    expect(Object.fromEntries(inches)).toEqual(Object.fromEntries(names.map((name) => [name, 3])))
  })
})

describe('the days of the packages', () => {
  /** On which something was done: one that is still to come is warned of. */
  const DONE = [
    ...['ncr.raised_date', 'task.completed_date'],
    ...['wps.approval_date', 'welding_machine.calibration_date'],
    ...each('wpqt_request', 'vt_date decision_date cert_date'),
    ...['wpqt_coupon.test_weld_date', 'qualification.cert_date'],
    ...['ndt_report.report_date', 'test_package.test_date'],
    ...each('punch_item', 'raised_date closed_date'),
    ...each('weld', 'fitup_date weld_date vt_date'),
  ]
  /** That are planned, or are the end of something; and those that may be either, of which nothing is said. */
  const OTHERS = [
    ...['ncr.target_date', 'task.due_date', 'wpqt_request.planned_date', 'weld.noi_date'],
    ...['consumable.expiry_date', 'welding_machine.calibration_due', 'qualification.expiry_date'],
    ...['wpqt_request.cert_expiry_date'],
    ...each('analysis_report', 'period_start period_end'),
    ...['ndt_request.request_date', 'test_package.test_release_date'],
    // measured, or the forecast of a day to come
    'weather_day.date',
  ]

  /** Every field that holds a day, also in a group, a table or a link. */
  const daysIn = (path: string, value: unknown): readonly (readonly [string, boolean])[] => {
    if (typeof value !== 'object' || value === null) return []
    const { type, happened } = value as JsonObject
    if (type === 'date' || type === 'datetime')
      return [[path.replace('.fields.', '.'), happened === true]]
    return Object.entries(value).flatMap(([name, one]) => daysIn(`${path}.${name}`, one))
  }

  it('are told apart one by one', () => {
    const days = Object.entries(definition['record_types'] as JsonObject).flatMap(([type, one]) =>
      daysIn(type, one),
    )
    const named = (isDone: boolean): readonly string[] =>
      days.flatMap(([path, done]) => (done === isDone ? [path] : [])).toSorted()
    expect(named(true)).toEqual(DONE.toSorted())
    expect(named(false)).toEqual(OTHERS.toSorted())
  })
})

describe('the other tables', () => {
  const LABEL = 'Qualification (certificate)'
  const QUALIFICATION = [
    ...words('cert_no cert_date welder standard processes material_groups positions'),
    ...words('thickness_min_mm thickness_max_mm dia_min_inch dia_max_inch expiry_date'),
  ]

  it.each(Object.keys(TYPED))('of the qualifications: what %s types into', (role) => {
    const table = tableOf('qualification_grid', role)
    const cells = ['project_manager', 'welding_engineer'].includes(role) ? QUALIFICATION : []
    const typed = table?.columns.flatMap(({ path, write }) => (write === undefined ? [] : [path]))
    expect(typed ?? []).toEqual(cells)
    expect(table?.create).toEqual(
      cells.length === 0
        ? undefined
        : { label: { tr: LABEL, en: LABEL }, ...{ carry: [], preset: [] } },
    )
  })

  it('ask in a column for what a new record needs, and only where one cell can', () => {
    // a certificate may come without its date, which is filled in here later (231)
    const date = tableOf('qualification_grid', 'welding_engineer')?.columns[1]
    expect([date?.path, date?.write]).toEqual([
      'cert_date',
      { field: 'cert_date', required: false, happened: true },
    ])
    // a request needs its welds, a report the result of each: both are said in the form of İş 7
    const both = ['project_manager', 'qc_engineer']
    for (const [view, roles] of [
      ['ndt_requests_grid', both],
      ['ndt_reports_grid', [...both, 'ndt_contractor']],
    ] as const)
      for (const role of roles) {
        const table = tableOf(view, role)
        expect(table).not.toHaveProperty('create')
        const isTyped = table?.columns.some(({ write }) => write !== undefined)
        expect([view, role, isTyped]).toEqual([view, role, true])
      }
  })

  it('do not take the welders of a weld in one cell: each place is a column', () => {
    const table = tableOf('weld_submit_grid', 'qc_engineer')
    const welders = table?.columns.find(({ path }) => path === 'welders')
    expect(welders).toBeDefined()
    expect(welders).not.toHaveProperty('write')
  })

  it('let nobody add an isometric or a spool who may not open one', () => {
    const adds = (view: string): readonly string[] =>
      Object.keys(TYPED).filter((role) => tableOf(view, role)?.create !== undefined)
    const openers = [
      ...['project_manager', 'qc_engineer', 'welding_engineer', 'construction_engineer'],
    ]
    expect(adds('iso_grid')).toEqual(openers)
    expect(adds('spool_grid')).toEqual(openers)
    // welds to be fitted up are chosen by a filter of the table
    expect(adds('fitup_submit_grid')).toEqual([])
  })

  it('let the quality and the welding engineer write an isometric and a spool only while it is opened (karar 129)', () => {
    const cells = {
      iso_grid: words('iso_no revision line area fabrication_company erection_company uploaded_by'),
      spool_grid: words('iso spool_no company'),
    }
    for (const [view, expected] of Object.entries(cells)) {
      const written = (role: string): readonly (readonly [string, string | undefined])[] =>
        (tableOf(view, role)?.columns ?? []).flatMap(({ path, write }) =>
          write === undefined ? [] : [[path, write.only] as const],
        )
      for (const role of ['qc_engineer', 'welding_engineer'])
        expect(written(role), role).toEqual(expected.map((path) => [path, 'create']))
      // who may do both is told nothing of it
      expect(written('construction_engineer')).toEqual(expected.map((path) => [path, undefined]))
      expect(written('qc_inspector')).toEqual([])
    }
  })

  it('open a drawing or a spool from the cell of its number, and nothing else from any cell', () => {
    const cellsOf = (role: string): readonly string[] =>
      [...compiled.tables.keys()].flatMap((view) =>
        (tableOf(view, role)?.columns ?? []).flatMap(({ path, write }) =>
          write?.opens === undefined ? [] : [`${view} ${path}: ${write.opens.type}`],
        ),
      )
    // the two lists of welds that wait for an inspection have the same cells as the weld log
    const all = ['weld_log_grid', 'weld_submit_grid', 'fitup_submit_grid'].flatMap((view) => [
      ...[`${view} iso: isometric`, `${view} spool: spool`],
    ])
    const opens = Object.keys(TYPED).filter((role) => cellsOf(role).length > 0)
    expect(opens).toEqual([
      ...['project_manager', 'qc_engineer', 'welding_engineer', 'construction_engineer'],
    ])
    for (const role of opens)
      expect(cellsOf(role).toSorted()).toEqual(['spool_grid iso: isometric', ...all].toSorted())
  })

  it('ask of a new drawing its revision, the area and the line its welds begin with and whose it is, and say no company themselves', () => {
    const columns = tableOf('weld_log_grid', 'construction_engineer')?.columns ?? []
    const [iso, spool] = ['iso', 'spool'].map(
      (path) => columns.find((column) => column.path === path)?.write?.opens,
    )
    const asked = (opens: typeof iso): unknown =>
      opens?.form.sections.map(({ fields }) =>
        fields.map(({ path, rule }) => [path, rule.required]),
      )
    expect([iso?.number.path, iso?.on, asked(iso)]).toEqual([
      ...['iso_no', undefined],
      [
        [
          ['revision', true],
          ['area', false],
          ['line', false],
          ['erection_company', false],
          ['fabrication_company', false],
        ],
      ],
    ])
    expect([spool?.number.path, spool?.on, asked(spool)]).toEqual([
      ...['spool_no', 'iso'],
      [[['company', false]]],
    ])
    expect([iso, spool].map((opens) => opens?.preset)).toEqual([undefined, undefined])
  })

  it('say of the owner of a WPS that others see it with some of them', () => {
    const owner = tableOf('wps_grid', 'welding_engineer')?.columns.find(
      ({ path }) => path === 'owner',
    )
    expect(owner?.write).toEqual({
      ...{ field: 'owner', required: true, key: true, owner: true, shares: true },
    })
  })
})

describe('whose a row is, in the tables a drawing or a spool is opened from', () => {
  /** What the company of the row is read from (K50); null: the table says no such thing. */
  const OWNERS = {
    weld_log_grid: 'company',
    spool_grid: 'company',
    fitup_submit_grid: null,
    weld_submit_grid: null,
  } as const
  const TABLES = Object.entries(OWNERS).flatMap(([view, owner]) =>
    ['project_manager', 'qc_engineer', 'construction_engineer'].map(
      (role) => [view, role, owner] as const,
    ),
  )
  /** The table with a company column that was added in the project (decision 0031, 6b-3). */
  const withCompany = (view: string): JsonObject => {
    const { record_type: type, columns } = (
      definition['views'] as Readonly<
        Record<string, { readonly record_type: string; readonly columns: readonly string[] }>
      >
    )[view] ?? { record_type: '', columns: [] }
    const label = { tr: 'PWHT company', en: 'PWHT company' }
    return change(
      definition,
      { at: ['record_types', type, 'fields', 'c_1'], set: { type: 'party', label, custom: true } },
      { at: ['views', view, 'columns'], set: [...columns, 'c_1'] },
    )
  }
  const companiesOf = (table: ViewDefinition | null): readonly (readonly [string, unknown])[] =>
    (table?.columns ?? []).flatMap(({ path, type, write }) =>
      type === 'party' && write !== undefined ? [[path, write.owner]] : [],
    )

  it.each(TABLES)('%s, %s: %s', (view, role, owner) => {
    const own = owner === null ? [] : [[owner, true]]
    expect(companiesOf(tableOf(view, role))).toEqual(own)
    const added = withCompany(view)
    expect(validateDefinition(added)).toEqual([])
    const access = effectiveAccess(compileAccess(added), person([role]))
    const table = viewDefinition(access, view, { models: compileRecords(added) })?.view ?? null
    // one more company to write, and the row is of the same one as before
    expect(companiesOf(table)).toEqual([...own, ['c_1', undefined]])
  })
})

describe('the bin', () => {
  it.each(Object.entries(BIN))('of %s is for these roles', (view, roles) => {
    const all = Object.keys(TYPED).filter((id) => tableOf(view, id)?.bin === true)
    expect(all.toSorted()).toEqual(roles)
  })
})
