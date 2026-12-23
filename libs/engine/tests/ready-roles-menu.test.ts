// The menu of the eleven roles of the packages, against a table written by hand from what each role reads
// (ready-roles.test.ts) and what each tab shows. When the packages change, this table is changed by hand with them.
import { describe, expect, it } from 'vitest'
import { compileAccess, effectiveAccess, menuOf } from '../src/index.ts'
import type { Access, AccessPerson } from '../src/index.ts'
import { change, person, readRealDefinition } from './support.ts'

const REAL = readRealDefinition()
const compiled = compileAccess(REAL)
const ORDER = ['core', 'welding', 'piping']

/** The tabs of each module. */
type Tabs = Readonly<Record<string, string>>

/** Every module and tab, in the order of the menu. */
const ALL: Tabs = {
  reporting: 'main_dashboard productivity_dashboard rejection_dashboard qa_report',
  weld_log: 'weld_log_grid spool_grid line_grid',
  inspections:
    'fitup_submit_grid fitup_queue weld_submit_grid weld_queue rejected_inspections_grid ' +
    'inspection_plan_matrix inspection_efficiency',
  isometrics: 'iso_grid iso_draft_grid iso_review_queue',
  ndt:
    'ndt_requests_grid ndt_backlog ndt_reports_grid ndt_log_grid ndt_rules_grid penalty_grid ' +
    'penalty_welds_grid penalty_dashboard first_rt_grid',
  test_packages: 'tp_grid tp_documents_grid tp_summary tp_matrix',
  punch: 'punch_grid punch_raise_queue punch_close_queue',
  site_3d: 'site_scene',
  ncr: 'ncr_grid ncr_closure_queue',
  welding_resources: 'welder_grid wps_grid wps_matrix pqr_grid consumable_grid machine_grid',
  wpqt: 'wpqt_grid qualification_grid tester_grid',
  tasks: 'task_grid task_dashboard staff_grid',
  site_data: 'weather_grid',
  analysis: 'analysis_grid',
}

const without = (...modules: string[]): Tabs =>
  Object.fromEntries(Object.entries(ALL).filter(([id]) => !modules.includes(id)))
const only = (...modules: string[]): Tabs =>
  Object.fromEntries(modules.map((id) => [id, ALL[id] ?? '']))

/** The other sides read neither the rules nor the penalties of the welders. */
const NDT_OF_OTHERS = 'ndt_backlog ndt_reports_grid ndt_log_grid penalty_welds_grid first_rt_grid'

/** Each role: how many modules and tabs, and which. */
const EXPECTED: Readonly<Record<string, readonly [count: string, tabs: Tabs]>> = {
  project_manager: ['14/50', ALL],
  qc_engineer: ['14/50', ALL],
  qc_inspector: ['11/44', without('reporting', 'site_3d', 'site_data')],
  welding_engineer: ['14/50', ALL],
  construction_engineer: ['14/50', ALL],
  subcon_quality: [
    '9/32',
    {
      ...only('weld_log', 'inspections', 'test_packages', 'punch', 'ncr'),
      // the isometrics given to it, not what is read out of their drawings
      isometrics: 'iso_grid iso_review_queue',
      ndt: `ndt_requests_grid ${NDT_OF_OTHERS}`,
      welding_resources: 'welder_grid wps_grid wps_matrix pqr_grid',
      wpqt: 'qualification_grid',
    },
  ],
  client_qc: ['14/50', ALL],
  third_party: [
    '9/28',
    {
      ...only('inspections', 'punch', 'ncr'),
      weld_log: 'weld_log_grid',
      // how far an isometric is reviewed is closed to it, so there is no queue
      isometrics: 'iso_grid',
      ndt: NDT_OF_OTHERS,
      test_packages: 'tp_grid tp_summary tp_matrix',
      welding_resources: 'welder_grid wps_grid wps_matrix pqr_grid',
      wpqt: 'wpqt_grid qualification_grid',
    },
  ],
  read_only: ['14/50', ALL],
  // the lists of welds by category are closed with the category
  ndt_contractor: [
    '4/8',
    {
      weld_log: 'weld_log_grid',
      ndt: 'ndt_requests_grid ndt_backlog ndt_reports_grid ndt_log_grid',
      ncr: ALL['ncr'] ?? '',
      wpqt: 'wpqt_grid',
    },
  ],
  // welds without their module: the dashboards and the site stay
  client_commissioning: ['4/12', only('reporting', 'test_packages', 'punch', 'site_3d')],
}
const OWNER = { accountOwner: true, isMember: false, partyId: null }

const of = (roles: readonly string[], more: Partial<AccessPerson> = {}): Access =>
  effectiveAccess(compiled, person(roles, more))
const tabsOf = (access: Access): Tabs =>
  Object.fromEntries(
    menuOf(access, ORDER).modules.map((m) => [m.id, m.views.map(({ id }) => id).join(' ')]),
  )
const countOf = (tabs: Tabs): string => {
  const views = Object.values(tabs).flatMap((all) => all.split(' '))
  return `${String(Object.keys(tabs).length)}/${String(views.length)}`
}

describe('the menu of the ready roles', () => {
  it('is written down for every role', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual(Object.keys(REAL['roles'] as object).sort())
  })

  it.each(Object.entries(EXPECTED))('%s', (role, [count, expected]) => {
    const tabs = tabsOf(of([role]))
    expect(tabs).toEqual(expected)
    // toEqual does not look at the order of the modules
    expect(Object.keys(tabs)).toEqual(Object.keys(ALL).filter((id) => Object.hasOwn(expected, id)))
    expect(countOf(tabs)).toBe(count)
  })

  it('is whole for the owner of the account without a role', () => {
    const tabs = tabsOf(of([], OWNER))
    expect(tabs).toEqual(ALL)
    expect(Object.keys(tabs)).toEqual(Object.keys(ALL))
    expect(countOf(tabs)).toBe('14/50')
  })

  it('is empty without a role, and for a role of another side without a party', () => {
    expect(tabsOf(of([]))).toEqual({})
    const others = ['subcon_quality', 'client_qc', 'third_party', 'ndt_contractor']
    for (const role of [...others, 'client_commissioning'])
      expect(tabsOf(of([role], { partyId: null })), role).toEqual({})
  })

  it('has the modules the permissions name, all of them', () => {
    for (const access of [of([], OWNER), of([]), ...Object.keys(EXPECTED).map((r) => of([r]))]) {
      const ids = menuOf(access, ORDER).modules.map(({ id }) => id)
      expect(ids.sort()).toEqual([...access.modules].sort())
    }
  })

  it('has one line of work, and the welders among the shared modules (54. karar)', () => {
    const { disciplines, modules } = menuOf(of([], OWNER), ORDER)
    expect(disciplines).toEqual([{ id: 'piping', label: { tr: 'Piping', en: 'Piping' } }])
    const shared = modules.filter(({ discipline }) => discipline === null).map(({ id }) => id)
    expect(shared).toEqual(['ncr', 'welding_resources', 'wpqt', 'tasks', 'site_data', 'analysis'])
  })

  it('counts thirty tables of records and one of step events', () => {
    const views = menuOf(of([], OWNER), ORDER).modules.flatMap((m) => m.views)
    const kinds = [...Map.groupBy(views, ({ type }) => type)].map(([kind, all]) => [
      kind,
      all.length,
    ])
    expect(Object.fromEntries(kinds)).toEqual({
      ...{ grid: 30, events: 1, queue: 6, dashboard: 9, matrix: 3, scene: 1 },
    })
  })
})

describe('an inspector who does not see the state of the inspections', () => {
  const hidden = compileAccess(
    change(REAL, {
      at: ['roles', 'qc_inspector', 'hidden_fields'],
      set: { weld: ['inspection_state'] },
    }),
  )
  const inspections = (...roles: string[]): string | undefined =>
    tabsOf(effectiveAccess(hidden, person(roles)))['inspections']

  it('has no tab that lists by it, and gets them back with another role', () => {
    expect(inspections('qc_inspector')).toBe('inspection_plan_matrix inspection_efficiency')
    expect(inspections('qc_inspector', 'read_only')).toBe(ALL['inspections'])
  })
})
