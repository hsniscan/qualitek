// The eleven roles of the packages as they are today, against a table written by hand (never generated from the code):
// what each may do on each record type once module, action and scope are put together. Part 4-1b changes the packages
// and this table with them.
import { describe, expect, it } from 'vitest'
import { compileAccess, effectiveAccess, queryPath, RECORD_ACTIONS } from '../src/index.ts'
import type { Access } from '../src/index.ts'
import type { JsonObject } from '@qualitek/definition'
import { person, readRealDefinition } from './support.ts'

const definition = readRealDefinition()
const compiled = compileAccess(definition)
const as = (role: string): Access => effectiveAccess(compiled, person([role]))

/**
 * r read, c create, u update, d delete, e export, i import; "link": only its key, as the target of a link; a type
 * that is not there: nothing at all.
 */
type Table = Readonly<Record<string, string>>

const row = (letters: string, types: string): Table =>
  Object.fromEntries(types.split(' ').map((t) => [t, letters]))

const WELDING = 'welder wps pqr consumable welding_machine'
const WPQT = 'wpqt_request wpqt_coupon wpqt_result qualification tester'
const PIPING = 'weld spool line isometric iso_weld_draft'
const NDT = 'ndt_rule ndt_request ndt_report penalty_assignment'
const TESTING = 'test_package tp_document punch_item'
/** Every type but analysis_report: no role has its module, so everyone who reads it only sees its key. */
const ALL = `ncr task staff weather_day ${WELDING} ${WPQT} ${PIPING} ${NDT} ${TESTING}`
const ANALYSIS = row('link', 'analysis_report')

const EXPECTED: Readonly<Record<string, Table>> = {
  project_manager: { ...row('rcudei', ALL), ...ANALYSIS },
  qc_engineer: {
    ...ANALYSIS,
    ...row('re', `weather_day ${WELDING} wpqt_coupon qualification tester spool line isometric`),
    ...row('rcue', 'ncr task staff wpqt_request wpqt_result iso_weld_draft ndt_report'),
    ...row('rcue', `penalty_assignment ${TESTING}`),
    ...row('rcudei', 'weld ndt_rule ndt_request'),
  },
  qc_inspector: {
    ...ANALYSIS,
    ...row('link', 'weather_day'),
    ...row('re', `staff ${WELDING} wpqt_coupon wpqt_result qualification tester`),
    ...row('re', 'spool line isometric iso_weld_draft ndt_rule ndt_report penalty_assignment'),
    ...row('re', 'test_package tp_document'),
    ...row('ru', 'task wpqt_request'),
    ...row('rcu', 'ncr punch_item'),
    ...row('rcue', 'weld ndt_request'),
  },
  welding_engineer: {
    ...ANALYSIS,
    ...row('re', `ncr staff weather_day spool line isometric iso_weld_draft ${NDT} ${TESTING}`),
    ...row('rcue', 'task wpqt_result'),
    ...row('rcudei', `${WELDING} wpqt_request wpqt_coupon qualification tester`),
    ...row('rue', 'weld'),
  },
  construction_engineer: {
    ...ANALYSIS,
    ...row('re', `staff weather_day ${WELDING} ${WPQT} ${NDT}`),
    ...row('rcu', 'ncr task'),
    ...row('rcudei', `${PIPING} test_package tp_document`),
    ...row('rcue', 'punch_item'),
  },
  // own company; wps, line, isometric, staff and tp_document name no company yet, so nothing opens them
  subcon_quality: {
    ...row('ru', 'ncr'),
    ...row('r', 'welder spool test_package ndt_request ndt_report'),
    ...row('ruei', 'weld'),
    ...row('rcu', 'punch_item'),
  },
  client_qc: {
    ...ANALYSIS,
    ...row('re', `task staff weather_day ${WELDING} ${WPQT} ${PIPING} ${NDT}`),
    ...row('re', 'test_package tp_document'),
    ...row('rcu', 'ncr punch_item'),
  },
  third_party: {
    ...row('r', 'welder wps pqr qualification wpqt_request wpqt_result wpqt_coupon'),
    ...row('r', 'weld ndt_request ndt_report test_package'),
    ...row('rcu', 'ncr punch_item'),
  },
  read_only: { ...row('r', ALL), ...ANALYSIS },
  // own company; the welder test results name no company yet
  ndt_contractor: {
    ...row('r', 'wpqt_request'),
    ...row('ru', 'ndt_request'),
    ...row('rcue', 'ndt_report'),
    ...row('link', 'weld'),
  },
  client_commissioning: {
    ...row('re', 'test_package tp_document'),
    ...row('rcue', 'punch_item'),
    ...row('link', 'weld staff'),
  },
}

/** Roles that see the register of welders without the identity document. */
const NO_ID_DOCUMENT = ['subcon_quality', 'client_qc', 'third_party', 'read_only']
/** Without a party these give nothing (karar 45). */
const NEED_PARTY = [
  ...['subcon_quality', 'client_qc', 'third_party', 'ndt_contractor', 'client_commissioning'],
]

const LETTERS = { read: 'r', create: 'c', update: 'u', delete: 'd', export: 'e', import: 'i' }
const types = Object.keys(definition['record_types'] as object)

function table(access: Access): Table {
  const cells = types.flatMap((type) => {
    const letters = RECORD_ACTIONS.filter((a) => access.record(type, a) !== null).map((a) =>
      a === 'assign' ? 'a' : LETTERS[a],
    )
    if (letters.length > 0) return [[type, letters.join('')]]
    return access.reference(type) === null ? [] : [[type, 'link']]
  })
  return Object.fromEntries(cells) as Table
}

describe('the ready roles', () => {
  it('are these eleven, all readable', () => {
    expect(Object.keys(definition['roles'] as object).sort()).toEqual(Object.keys(EXPECTED).sort())
    expect(compiled.problems).toEqual([])
    expect(types).toHaveLength(27)
  })

  it.each(Object.entries(EXPECTED))('%s', (role, expected) => {
    expect(table(as(role))).toEqual(expected)
  })

  it('hide the identity document of a welder from the other sides and from readers', () => {
    const readers = Object.keys(EXPECTED).filter((r) => as(r).record('welder', 'read') !== null)
    const hidden = readers.filter(
      (r) => as(r).record('welder', 'read')?.permits[0]?.visible.has('id_document') !== true,
    )
    expect(hidden.sort()).toEqual([...NO_ID_DOCUMENT].sort())
  })

  it('manage the project only as project manager', () => {
    const rights = Object.fromEntries(
      Object.keys(EXPECTED).map((r) => [r, [as(r).definition, as(r).manageRoles]]),
    )
    const none = Object.fromEntries(Object.keys(EXPECTED).map((r) => [r, ['none', false]]))
    expect(rights).toEqual({
      ...none,
      project_manager: ['edit', true],
      qc_engineer: ['view', false],
    })
  })

  it('give nothing without a party when they are for another side', () => {
    const empty = Object.keys(EXPECTED).filter((r) => {
      const access = effectiveAccess(compiled, person([r], { partyId: null }))
      return Object.keys(table(access)).length === 0
    })
    expect(empty.sort()).toEqual([...NEED_PARTY].sort())
  })
})

describe('the views of the packages', () => {
  it('read only paths the layer can follow', () => {
    const manager = as('project_manager')
    const views = Object.values(definition['views'] as JsonObject) as JsonObject[]
    const list = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : [])
    const paths = views.flatMap((view) =>
      [...list(view['columns']), ...list(view['filters'])].flatMap((p) =>
        // 'group:<id>' is a group of columns, not a path
        typeof p === 'string' && !p.includes(':')
          ? [[view['record_type'] as string, p] as const]
          : [],
      ),
    )
    const readable = paths.filter(([type]) => manager.record(type, 'read') !== null)
    expect(readable.length).toBeGreaterThan(200)
    const unread = readable.filter(([type, path]) => {
      const grant = manager.record(type, 'read')
      return grant === null || queryPath(manager, grant, path) === null
    })
    // a rollup whose value is a link is shown and cannot be asked before İş 5 (query.ts): one column, no filter
    expect(unread).toEqual([['spool', 'test_package']])
    const filters = views.flatMap((view) =>
      list(view['filters']).map((path) => `${view['record_type'] as string}.${path as string}`),
    )
    expect(filters.length).toBeGreaterThan(20)
    expect(filters).not.toContain('spool.test_package')
  })
})

describe('with party access written in (tools/fixtures/access_example.json)', () => {
  const written = compileAccess(readRealDefinition({ example: true }))

  it('an NDT company sees these fields of a weld and no other', () => {
    const access = effectiveAccess(written, person(['ndt_contractor']))
    expect([...(access.record('weld', 'read')?.permits[0]?.visible ?? [])].sort()).toEqual(
      [
        ...['id', 'iso', 'spool', 'weld_no', 'company'], // always, the key and the party field
        ...['size_inch', 'thickness_mm', 'piping_class', 'weld_type', 'area', 'location'],
        ...['sides', 'sides.material_grade'],
      ].sort(),
    )
  })

  it('it does not see how many welds of its request are reported: that counts hidden results', () => {
    const access = effectiveAccess(written, person(['ndt_contractor']))
    const visible = access.record('ndt_request', 'read')?.permits[0]?.visible
    expect(visible?.has('request_no')).toBe(true)
    expect(visible?.has('reported_count')).toBe(false)
  })
})
