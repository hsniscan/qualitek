// The eleven roles of the packages, against tables written by hand from decision 0020, "Beklenen tablolar" (never
// generated from the code): what each may do on each record type once module, action and scope are put together, what
// the narrow ones see of a record, and where a duty meets a record that is only read.
import { describe, expect, it } from 'vitest'
import { compileAccess, effectiveAccess, queryPath, RECORD_ACTIONS } from '../src/index.ts'
import type { Access, LinkStep, Way } from '../src/index.ts'
import type { JsonObject } from '@qualitek/definition'
import { change, DEFINITION, person, readRealDefinition } from './support.ts'

const definition = readRealDefinition()
const compiled = compileAccess(definition)
const as = (role: string): Access => effectiveAccess(compiled, person([role]))

/**
 * r read, c create, u update, d delete, e export, i import, a assign; "link": only its key, as the target of a link; a type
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
const CORE = 'ncr task staff weather_day analysis_report'
const ALL = `${CORE} ${WELDING} ${WPQT} ${PIPING} ${NDT} ${TESTING}`

const EXPECTED: Readonly<Record<string, Table>> = {
  // gives work to an inspection company, like the quality engineer (karar 38)
  project_manager: { ...row('rcudei', ALL), ...row('rcudeia', 'weld test_package wpqt_request') },
  qc_engineer: {
    ...row('re', `weather_day ${WELDING} wpqt_coupon qualification tester line`),
    // opens one that is not there yet, and neither changes nor deletes it (karar 129; decision 0024 §10.1)
    ...row('rce', 'spool isometric'),
    ...row('rcue', 'ncr task staff analysis_report wpqt_result iso_weld_draft ndt_report'),
    ...row('rcue', 'penalty_assignment tp_document punch_item'),
    ...row('rcudei', 'ndt_rule ndt_request'),
    ...row('rcudeia', 'weld'),
    ...row('rcuea', 'wpqt_request test_package'),
  },
  qc_inspector: {
    ...row('link', 'weather_day'),
    ...row('re', `staff analysis_report ${WELDING} wpqt_coupon wpqt_result qualification tester`),
    ...row('re', 'spool line isometric iso_weld_draft ndt_rule ndt_report penalty_assignment'),
    ...row('re', 'test_package tp_document'),
    ...row('ru', 'task wpqt_request'),
    ...row('rcu', 'ncr punch_item'),
    ...row('rcue', 'weld ndt_request'),
  },
  welding_engineer: {
    ...row('re', `ncr staff weather_day analysis_report ${NDT} ${TESTING}`),
    ...row('re', 'iso_weld_draft'),
    // the log of the time before the program is uploaded by this role too (decision 0025 §3)
    ...row('rcei', 'spool line isometric'),
    ...row('rcue', 'task wpqt_result'),
    // the documents of a subcontractor too (karar 63)
    ...row('rcudei', `${WELDING} wpqt_request wpqt_coupon qualification tester`),
    ...row('rcuei', 'weld'),
  },
  construction_engineer: {
    ...row('re', `staff weather_day analysis_report ${WELDING} ${WPQT} ${NDT}`),
    ...row('rcu', 'ncr task'),
    ...row('rcudei', `${PIPING} test_package tp_document`),
    ...row('rcue', 'punch_item'),
  },
  subcon_quality: {
    ...row('r', 'welder wps pqr qualification spool line isometric'),
    ...row('r', 'ndt_request ndt_report test_package tp_document'),
    ...row('ru', 'ncr'),
    ...row('rcu', 'punch_item'),
    ...row('ruei', 'weld'),
    ...row('link', 'staff'),
  },
  client_qc: {
    ...row('re', `task staff weather_day analysis_report ${WELDING} ${WPQT} ${PIPING} ${NDT}`),
    ...row('re', 'test_package tp_document'),
    ...row('rcu', 'ncr punch_item'),
  },
  third_party: {
    ...row('r', 'welder wps pqr qualification wpqt_request wpqt_coupon wpqt_result'),
    ...row('r', 'weld isometric ndt_report test_package'),
    ...row('rcu', 'ncr punch_item'),
  },
  read_only: row('r', ALL),
  ndt_contractor: {
    ...row('r', 'ncr wpqt_request wpqt_coupon weld ndt_request'),
    ...row('rcu', 'wpqt_result'),
    ...row('rcue', 'ndt_report'),
  },
  client_commissioning: {
    ...row('re', 'test_package tp_document'),
    ...row('rcue', 'punch_item'),
    ...row('link', 'weld staff'),
  },
}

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

  // the identity document is not kept any more; what is left is no secret to who works with welders (decision 0025)
  it('that read a welder see all of a welder, but for the inspection company', () => {
    const fields = [...(compiled.types.get('welder')?.fields.keys() ?? [])]
    expect(fields).not.toContain('id_document')
    const readers = Object.keys(EXPECTED).filter((r) => as(r).record('welder', 'read') !== null)
    const narrowed = readers.filter((r) => {
      const visible = as(r).record('welder', 'read')?.permits[0]?.visible
      return fields.some((field) => visible?.has(field) !== true)
    })
    expect(narrowed).toEqual(['third_party'])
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

  it('show the places of the welders to a role exactly when it sees the field (5-0b)', () => {
    const columns = (definition['views'] as Record<string, JsonObject>)['weld_log_grid']?.[
      'columns'
    ]
    const places = (columns as readonly unknown[]).filter(
      (c): c is string => typeof c === 'string' && c.startsWith('welders['),
    )
    expect(places).toHaveLength(4)
    const open = Object.keys(definition['roles'] as JsonObject).filter((key) => {
      const access = as(key)
      const grant = access.record('weld', 'read')
      const asked = ['welders', ...places].map(
        (path) => grant !== null && queryPath(access, grant, path) !== null,
      )
      expect(new Set(asked).size, key).toBe(1)
      return asked[0]
    })
    // the NDT company sees no welder of a weld (karar 42); the commissioning team no weld
    const closed = ['ndt_contractor', 'client_commissioning']
    const all = Object.keys(definition['roles'] as JsonObject)
    expect(open).toEqual(all.filter((key) => !closed.includes(key)))
  })
})

/** The fields a role sees of a record type, without those it always sees: the id, the key and the party fields. */
function seen(role: string, type: string): string[] {
  const { key = [], partyField, secondField } = compiled.types.get(type) ?? {}
  const always = ['id', ...key, partyField, secondField]
  const visible = as(role).record(type, 'read')?.permits[0]?.visible ?? new Set<string>()
  return [...visible].filter((path) => !always.includes(path)).sort()
}

describe('the fields of the narrow roles', () => {
  it('an NDT company sees these of a weld and no other (karar 42)', () => {
    expect(seen('ndt_contractor', 'weld')).toEqual(
      [
        ...['size_inch', 'thickness_mm', 'piping_class', 'weld_type', 'area', 'location'],
        ...['sides', 'sides.material_grade'],
      ].sort(),
    )
  })

  it('it does not see how many welds of its request are reported: that counts hidden results', () => {
    expect(seen('ndt_contractor', 'ndt_request')).toContain('weld_count')
    expect(seen('ndt_contractor', 'ndt_request')).not.toContain('reported_count')
  })

  it('an inspection company sees these of an isometric and no other (karar 65)', () => {
    expect(seen('third_party', 'isometric')).toEqual(
      ['revision', 'area', 'fluid_code', 'piping_class', 'size_inch', 'drawing'].sort(),
    )
    const always = as('third_party').record('isometric', 'read')?.permits[0]?.visible
    for (const path of ['iso_no', 'fabrication_company', 'erection_company'])
      expect(always?.has(path), path).toBe(true)
  })

  it('and of a welder who he is and what he is qualified for (karar 39)', () => {
    expect(seen('third_party', 'welder')).toEqual(
      [
        // and the number, which is the key
        ...['name', 'status', 'qualified_wps'],
        ...['next_qualification_expiry', 'days_to_expiry', 'valid_qualifications'],
      ].sort(),
    )
  })

  it('a subcontractor sees no totals of a line: they are of the other companies too (karar 41)', () => {
    const all = Object.keys(
      (definition['record_types'] as Record<string, Record<string, object>>)['line']?.['fields'] ??
        {},
    )
    const hidden = all.filter((f) => f !== 'line_no' && !seen('subcon_quality', 'line').includes(f))
    expect(hidden.sort()).toEqual(['progress_percent', 'weld_count'])
  })
})

/**
 * What opens a record to a narrow role, a word per way (decision 0014 §6, §7; 0020): `owner` and `second` are its party
 * fields, `opened` who opened it, `assigned` the work given to a party, `shared` the documents of the main contractor;
 * a path names the links, then whose the record at its end must be. `(closed: …)`: fields that open only when every
 * record of the second path is the company's own.
 */
const WAYS: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  subcon_quality: {
    weld: ['owner', 'ndt_request.welds = second'],
    isometric: ['owner', 'second'],
    line: ['isometric.line = owner', 'isometric.line = second'],
    spool: [
      'owner',
      'iso = second (closed: created_at created_by test_package updated_at updated_by weld_count | weld.spool = owner)',
    ],
    test_package: ['owner'],
    tp_document: ['test_package = owner'],
    wps: ['owner', 'shared main_contractor'],
    pqr: ['owner', 'shared main_contractor'],
    welder: ['owner'],
    qualification: ['welder = owner'],
    ndt_request: ['owner', 'second'],
    ndt_report: ['owner', 'welds = owner'],
    ncr: ['owner'],
    punch_item: ['owner', 'test_package = owner'],
    staff: ['owner'],
  },
  ndt_contractor: {
    weld: ['owner', 'ndt_request.welds = second'],
    wpqt_request: ['owner', 'second'],
    wpqt_result: ['owner'],
    wpqt_coupon: ['request = second'],
    ndt_request: ['owner', 'second'],
    ndt_report: ['owner', 'welds = owner'],
    ncr: ['owner'],
  },
  third_party: {
    weld: ['owner', 'opened', 'assigned'],
    isometric: ['owner', 'opened', 'weld.iso = assigned'],
    test_package: ['owner', 'opened', 'assigned'],
    wps: ['owner', 'opened', 'wpqt_request.wps = assigned', 'weld.wps = assigned'],
    pqr: [
      ...['owner', 'opened'],
      ...['wps.pqrs, wpqt_request.wps = assigned', 'wps.pqrs, weld.wps = assigned'],
    ],
    welder: ['owner', 'opened', 'wpqt_request.welder = assigned', 'weld.welders = assigned'],
    qualification: ['opened', 'wpqt_request = assigned', 'welder, weld.welders = assigned'],
    wpqt_request: ['owner', 'opened', 'assigned'],
    wpqt_result: ['owner', 'opened', 'request = assigned'],
    wpqt_coupon: ['opened', 'request = assigned'],
    ndt_report: ['owner', 'opened', 'welds = assigned'],
    ncr: ['owner', 'opened'],
    punch_item: ['owner', 'opened'],
  },
}

const linksOf = (link: readonly LinkStep[]): string =>
  link.map(({ field, reverse, to }) => (reverse ? `${to}.${field}` : field)).join(', ')

function wayText(way: Way): string {
  if (way.kind === 'creator') return 'opened'
  if (way.kind === 'shared') return `shared ${way.ownerKinds.join(' ')}`
  if (way.kind !== 'via') return way.kind
  const { link, holder, whole } = way
  if (whole === undefined) return `${linksOf(link)} = ${holder}`
  const closed = `${[...whole.fields].sort().join(' ')} | ${linksOf(whole.link)} = ${whole.holder}`
  return `${linksOf(link)} = ${holder} (closed: ${closed})`
}

/** To which kinds of party the work of a record is given (karar 38); of any other type it cannot be. */
const GIVEN_TO: Readonly<Record<string, readonly string[]>> = {
  weld: ['third_party'],
  test_package: ['third_party'],
  wpqt_request: ['third_party'],
}

describe('work that is assigned', () => {
  it('goes to an inspection company alone, and is of these three types', () => {
    const found = types.map((t) => [t, compiled.types.get(t)?.assignable ?? []] as const)
    expect(Object.fromEntries(found.filter(([, kinds]) => kinds.length > 0))).toEqual(GIVEN_TO)
  })
})

describe('the records of the narrow roles', () => {
  it.each(Object.entries(WAYS))('%s', (role, expected) => {
    const access = as(role)
    const found = types.flatMap((type) => {
      const reach = (access.record(type, 'read') ?? access.reference(type))?.permits[0]?.reach
      return reach === undefined || reach === 'all' ? [] : [[type, reach.map(wayText).sort()]]
    })
    const sorted = Object.entries(expected).map(([type, ways]) => [type, [...ways].sort()])
    expect(Object.fromEntries(found)).toEqual(Object.fromEntries(sorted))
  })
})

/** Workflow, role with a duty in it, and the way by which that role also only reads such records (0020 §7). */
const DUTY_MEETS_READING = [
  ['weld_inspection', 'subcon_quality', 'ndt_request.welds = second'],
  ['punch_closure', 'subcon_quality', 'test_package = owner'],
]

const list = (v: unknown): readonly JsonObject[] => (Array.isArray(v) ? (v as JsonObject[]) : [])
const texts = (v: unknown): readonly string[] => (Array.isArray(v) ? (v as string[]) : [])

/** Every role named by a step, a state, a transition, a point, a plan or the workflow itself, per workflow. */
function duties(from: JsonObject): readonly (readonly [id: string, type: string, role: string])[] {
  const { inspection_plans: plans, ...workflows } = from['workflows'] as Record<string, JsonObject>
  return Object.entries(workflows).flatMap(([id, workflow]) => {
    const planned = list(plans)
      .filter((plan) => plan['workflow'] === id)
      .flatMap((plan) => Object.values(plan['steps'] as Record<string, JsonObject>))
    const parts = ['steps', 'states', 'transitions'].flatMap((part) => list(workflow[part]))
    const roles = [workflow, ...parts, ...planned].flatMap((place) => [
      ...['submit_roles', 'approve_roles', 'revoke_roles', 'roles'].flatMap((k) => texts(place[k])),
      ...Object.keys((place['points'] ?? {}) as object),
    ])
    return [...new Set(roles)].map((role) => [id, workflow['record_type'] as string, role] as const)
  })
}

/** Where a role has a duty and a way by which it only reads such records. */
function dutiesOnOthers(from: JsonObject): readonly (readonly string[])[] {
  const of = compileAccess(from)
  return duties(from).flatMap(([id, type, role]) => {
    const reach = effectiveAccess(of, person([role])).record(type, 'read')?.permits[0]?.reach
    const ways = reach === undefined || reach === 'all' ? [] : reach
    return ways
      .filter(({ kind }) => kind === 'via' || kind === 'shared')
      .map((way) => [id, role, wayText(way)])
  })
}

describe('a duty in a workflow and records that are only read', () => {
  it('meet in these two places: checkStep keeps the role to its own work there', () => {
    expect(new Set(duties(definition).map(([id]) => id)).size).toBeGreaterThan(7)
    expect(dutiesOnOthers(definition).toSorted()).toEqual([...DUTY_MEETS_READING].sort())
  })

  it('nobody with a duty is without records of their own there: the rule stops no one', () => {
    for (const [id, type, role] of duties(definition))
      expect(as(role).step(type), `${id} ${role}`).not.toBeNull()
  })

  it('is found wherever a duty is written, for a transition too (made up)', () => {
    const call = ['workflows', 'call_flow']
    // the state chain is put on jobs, which the role also reads through a call sent to it
    const onJobs = change(DEFINITION, { at: [...call, 'record_type'], set: 'job' })
    const met = ['call_flow', 'sub', 'call.jobs = second']
    expect(dutiesOnOthers(onJobs)).not.toContainEqual(met)
    const roles = ['sub']
    for (const op of [
      { at: [...call, 'transitions'], set: [{ from: 'open', to: 'closed', roles }] },
      { at: [...call, 'states'], set: ['open', { id: 'closed', approve_roles: roles }] },
      { at: [...call, 'submit_roles'], set: roles },
    ])
      expect(dutiesOnOthers(change(onJobs, op)), op.at.join('.')).toContainEqual(met)
  })
})
