// When a tab is shown (decision 0017 §6): each line of the table, and the tables whose filter gives a hidden field
// away. A definition here has one tab, in a module everyone asked about has.
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { compileAccess, effectiveAccess, menuOf } from '../src/index.ts'
import type { AccessPerson } from '../src/index.ts'
import { conditionPaths } from '../src/access/menu-filter.ts'
import { change, DEFINITION, person, role } from './support.ts'

const label = { tr: 'x', en: 'x' }
const metric = (type: string, where?: object): object => ({
  ...{ label, module: 'papers', record_type: type, count: '*' },
  ...(where === undefined ? {} : { where }),
})
const layer = (id: string, target: string): object => ({
  ...{ id, module: 'papers', label, target },
  ...{ color_by: 'id', palette: 'options' },
})
const JOB_EVENTS = { field: 'workflow', is: 'job_flow' }
const SPOT_EVENTS = { field: 'workflow', is: 'spot_flow' }

const BASE = change(
  DEFINITION,
  { at: ['project', 'settings', 'site_codes'], set: { label, type: 'text_list', value: ['a'] } },
  { at: ['project', 'settings', 'one_code'], set: { label, type: 'text', value: 'a' } },
  { at: ['metrics', 'jobs_all'], set: metric('job') },
  { at: ['metrics', 'spots_all'], set: metric('spot') },
  { at: ['metrics', 'job_events'], set: metric('step_event', JOB_EVENTS) },
  { at: ['metrics', 'spot_events'], set: metric('step_event', SPOT_EVENTS) },
  { at: ['metrics', 'events_of_nothing'], set: metric('step_event') },
  { at: ['metrics', 'ghosts'], set: metric('ghost') },
  { at: ['scene', 'layers'], set: [layer('job_layer', 'job'), layer('spot_layer', 'spot')] },
  // reads jobs and does not see their state
  {
    at: ['roles', 'blind'],
    set: role({ records: { job: ['read'] }, hidden_fields: { job: ['job_state'] } }),
  },
  { at: ['roles', 'clerk'], set: role({ modules: ['papers'], records: { doc: ['read'] } }) },
)

/** The definition with this as the only tab. */
const withView = (view: object, ...more: FixtureOp[]): JsonObject =>
  change(
    BASE,
    { at: ['views', 'the_view'], set: { label, module: 'papers', ...view } },
    { at: ['modules', 'papers', 'menu'], set: ['the_view'] },
    ...more,
  )

const OWNER: Partial<AccessPerson> = { accountOwner: true, isMember: false, partyId: null }

interface Seen {
  /** 'owner' is the owner of the account without a role, 'a+b' somebody with two roles. */
  readonly by: (who: string) => boolean
  readonly type: string | undefined
  readonly problems: readonly unknown[]
}

function see(definition: JsonObject): Seen {
  const compiled = compileAccess(definition)
  const viewsOf = (who: string): readonly { readonly id: string; readonly type: string }[] => {
    const asking = who === 'owner' ? person([], OWNER) : person(who.split('+'))
    return menuOf(effectiveAccess(compiled, asking), []).modules.flatMap((m) => m.views)
  }
  return {
    by: (who) => viewsOf(who).some(({ id }) => id === 'the_view'),
    type: viewsOf('owner')[0]?.type,
    problems: compiled.problems,
  }
}

const PEOPLE = ['owner', 'boss', 'sub', 'checker', 'blind', 'linker', 'clerk']
/** Who of PEOPLE sees the view. */
function seenBy(view: object): string[] {
  const seen = see(withView(view))
  expect(seen.problems).toEqual([])
  return PEOPLE.filter(seen.by)
}
const READS_JOBS = ['owner', 'boss', 'sub', 'checker', 'blind']
const SEES_STATE = ['owner', 'boss', 'sub', 'checker']
/** linker reads jobs without their module: only as the target of a link (decision 0014 §4). */
const REACHES_JOBS = [...READS_JOBS, 'linker']
const REACHES_SPOTS = ['owner', 'boss', 'sub', 'checker']

const grid = (more: object = {}): object => ({ type: 'grid', record_type: 'job', ...more })
const events = (where?: object): object => ({
  ...{ type: 'grid', record_type: 'step_event' },
  ...(where === undefined ? {} : { where }),
})
const dashboard = (...metrics: string[]): object => ({
  type: 'dashboard',
  parts: metrics.map((id) => ({ kind: 'number', metric: id })),
})
const scene = (...layers: string[]): object => ({ type: 'scene', layers })

describe('a tab of records', () => {
  it.each<[string, object, readonly string[]]>([
    ['a table', grid(), READS_JOBS],
    [
      'a matrix of records',
      { type: 'matrix', record_type: 'job', rows: 'owner', columns: 'done', cell: 'count' },
      READS_JOBS,
    ],
    // it shows the plan of the workflow, not the state of a record
    [
      'a matrix of an inspection plan',
      { type: 'matrix', source: 'inspection_plan', workflow: 'job_flow' },
      READS_JOBS,
    ],
    ['a queue', { type: 'queue', workflow: 'job_flow', step: 'open' }, SEES_STATE],
  ])('%s needs its type open as a list', (_name, view, who) => {
    expect(seenBy(view)).toEqual(who)
  })
})

describe('a tab of numbers or of the site', () => {
  it('needs one part whose type is open, be it only through a link', () => {
    expect(seenBy(dashboard('jobs_all'))).toEqual(REACHES_JOBS)
    expect(seenBy(dashboard('spots_all'))).toEqual(REACHES_SPOTS)
    expect(seenBy(dashboard('spots_all', 'jobs_all'))).toEqual(REACHES_JOBS)
  })

  it('a scene, by what its layers colour', () => {
    expect(seenBy(scene('job_layer'))).toEqual(REACHES_JOBS)
    expect(seenBy(scene('spot_layer'))).toEqual(REACHES_SPOTS)
    expect(seenBy(scene('spot_layer', 'job_layer'))).toEqual(REACHES_JOBS)
  })

  it('a part of step events is asked as the others: by the type of the workflow, not its state', () => {
    expect(seenBy(dashboard('job_events'))).toEqual(REACHES_JOBS)
    expect(seenBy(dashboard('spot_events'))).toEqual(REACHES_SPOTS)
  })

  it('a part that names nothing opens nothing and closes nothing, and is told once', () => {
    const lost = (part: string, reason: string): object => ({
      ...{ kind: 'view_part_unresolved', module: 'papers', view: 'the_view' },
      ...{ part, reason },
    })
    // the same number may stand in a dashboard more than once
    const parts = ['ghosts', 'no_metric', 'events_of_nothing', 'jobs_all', 'ghosts']
    const numbers = see(withView(dashboard(...parts)))
    expect(PEOPLE.filter(numbers.by)).toEqual(REACHES_JOBS)
    const unknown = [lost('ghosts', 'unknown_record_type'), lost('no_metric', 'unknown_part')]
    expect(numbers.problems).toEqual([...unknown, lost('events_of_nothing', 'unknown_workflow')])
    const site = see(withView(scene('no_layer', 'job_layer')))
    expect(PEOPLE.filter(site.by)).toEqual(REACHES_JOBS)
    expect(site.problems).toEqual([lost('no_layer', 'unknown_part')])
    // when none is left the tab goes, and both are told
    const none = see(withView(dashboard('ghosts', 'no_metric')))
    expect(PEOPLE.filter(none.by)).toEqual([])
    const hidden = { kind: 'view_unresolved', module: 'papers', view: 'the_view' }
    expect(none.problems).toEqual([{ ...hidden, reason: 'nothing_to_show' }, ...unknown])
  })
})

describe('a table of step events', () => {
  const rejected = { field: 'action', is: 'rejected' }

  it.each<[string, object]>([
    ['alone', JOB_EVENTS],
    ['in a list', { field: 'workflow', in: ['job_flow'] }],
    ['among others that must hold', { all: [rejected, JOB_EVENTS] }],
    ['deeper', { all: [{ all: [JOB_EVENTS] }, rejected] }],
  ])('is a kind of its own, asked by its workflow: %s', (_name, where) => {
    // workflow and action are no fields of a job: asking for them would take the tab from everyone
    expect(seenBy(events(where))).toEqual(SEES_STATE)
    expect(see(withView(events(where))).type).toBe('events')
  })

  it('of two workflows needs both', () => {
    // checker reads no calls
    const both = ['owner', 'boss', 'sub']
    expect(seenBy(events({ field: 'workflow', in: ['job_flow', 'call_flow'] }))).toEqual(both)
    const calls = { field: 'workflow', is: 'call_flow' }
    expect(seenBy(events({ all: [JOB_EVENTS, calls] }))).toEqual(both)
    expect(seenBy(events({ all: [calls, JOB_EVENTS] }))).toEqual(both)
  })
})

describe('a filter that is always on', () => {
  // viewer sees every job without its note; sub its own without cost and crew.hours; boss all of it
  const WHO = ['owner', 'boss', 'sub', 'viewer', 'boss+viewer', 'sub+viewer']
  const filtered = (where: object): string[] => {
    const seen = see(withView(grid({ where })))
    expect(seen.problems).toEqual([])
    return WHO.filter(seen.by)
  }
  const note = { field: 'note', is_not: null }
  const cost = { field: 'cost', gt: 1 }
  const done = { field: 'done', is: true }

  it('on open fields closes nothing', () => {
    expect(filtered(done)).toEqual(WHO)
    expect(filtered({ field: 'site_code', is: 'settings.one_code' })).toEqual(WHO)
    expect(filtered({ field: 'site_code', in: 'settings.site_codes' })).toEqual(WHO)
    expect(filtered({ field: 'created_at', lt: 'today' })).toEqual(WHO)
    expect(filtered({ field: 'job_state', in: [null, 'open:approved'] })).toEqual(WHO)
  })

  it('on a field the person cannot filter by closes the tab', () => {
    // with sub's own jobs beside all jobs without a note, the note is not seen on every row
    expect(filtered(note)).toEqual(['owner', 'boss', 'sub', 'boss+viewer'])
    // viewer sees the cost of every job
    expect(filtered(cost)).toEqual(['owner', 'boss', 'viewer', 'boss+viewer', 'sub+viewer'])
    // worked out from the cost
    expect(filtered({ field: 'double_cost', gt: 1 })).toEqual(filtered(cost))
  })

  it.each<[string, object]>([
    ['any', { any: [done, note] }],
    ['all', { all: [done, note] }],
    ['not', { not: note }],
    ['deep inside', { all: [done, { any: [done, { not: { all: [note] } }] }] }],
  ])('wherever it is written: %s', (_name, where) => {
    expect(filtered(where)).toEqual(['owner', 'boss', 'sub', 'boss+viewer'])
  })

  it('on a linked record', () => {
    // a linked job without a note to see counts as empty, so two roles do not close it (query.ts)
    const who = ['owner', 'boss', 'sub', 'boss+viewer', 'sub+viewer']
    expect(filtered({ field: 'origin.note', is: 'a' })).toEqual(who)
  })

  it.each<[string, JsonObject, readonly string[]]>([
    ['compared with', { field: 'site_code', is: 'this.note' }, ['site_code', 'note']],
    ['one of the values', { field: 'site_code', in: ['a', 'this.note'] }, ['site_code', 'note']],
    ['by each', { each: 'origin', field: 'note', is: 'a' }, ['origin.note']],
    [
      ...(['by each, compared'] as const),
      { each: 'origin', field: 'site_code', is: 'item.note' },
      ['origin.site_code', 'origin.note'],
    ],
  ])('no list runs it yet, and all it reads is known: %s', (_name, where, paths) => {
    expect(conditionPaths(where)).toEqual(paths)
  })

  it('through a link asks the linked type too', () => {
    // clerk reads documents, not the proofs
    const where = { field: 'proofs.proof_no', is: 'a' }
    const seen = see(withView(grid({ record_type: 'doc', where })))
    expect(seen.problems).toEqual([])
    expect(['owner', 'boss', 'clerk'].filter(seen.by)).toEqual(['owner', 'boss'])
  })
})

describe('what cannot be worked out', () => {
  const problem = (reason: string): object => ({
    ...{ kind: 'view_unresolved', module: 'papers', view: 'the_view' },
    reason,
  })
  const flow = (more: object): object => events({ field: 'workflow', ...more })

  it.each<[string, object, string]>([
    ['a kind that is not known', { type: 'chart', record_type: 'job' }, 'unknown_type'],
    ['a kind with no place in a menu', { type: 'form', record_type: 'job' }, 'unknown_type'],
    ['a kind whose screen comes later', { type: 'plan', record_type: 'job' }, 'unknown_type'],
    ['no kind', { record_type: 'job' }, 'unknown_type'],
    ['a table of nothing', grid({ record_type: 'ghost' }), 'unknown_record_type'],
    ['a name every object has', grid({ record_type: 'constructor' }), 'unknown_record_type'],
    ['a queue of nothing', { type: 'queue', workflow: 'ghost' }, 'unknown_workflow'],
    [
      'a queue of a name every object has',
      { type: 'queue', workflow: 'constructor' },
      'unknown_workflow',
    ],
    ['step events without a condition', events(), 'unknown_workflow'],
    [
      'step events of another condition',
      events({ field: 'action', is: 'rejected' }),
      'unknown_workflow',
    ],
    [
      'step events of a workflow or not',
      events({ any: [JOB_EVENTS, { field: 'action', is: 'x' }] }),
      'unknown_workflow',
    ],
    ['step events of the other workflows', events({ not: JOB_EVENTS }), 'unknown_workflow'],
    ['step events of all but one', flow({ is_not: 'job_flow' }), 'unknown_workflow'],
    ['step events of a setting', flow({ in: 'settings.x' }), 'unknown_workflow'],
    ['step events of a setting, one', flow({ is: 'settings.x' }), 'unknown_workflow'],
    ['step events of no workflow', flow({ in: [] }), 'unknown_workflow'],
    ['step events of a number too', flow({ in: ['job_flow', 1] }), 'unknown_workflow'],
    ['step events of one that is gone too', flow({ in: ['job_flow', 'x'] }), 'unknown_workflow'],
    ['a matrix of step events', { type: 'matrix', record_type: 'step_event' }, 'unknown_workflow'],
    ['no numbers', dashboard(), 'nothing_to_show'],
    ['no layers', { type: 'scene' }, 'nothing_to_show'],
    ['a filter on no field', grid({ where: { field: 'ghost', is: 1 } }), 'unreadable_filter'],
    [
      'a filter over other records',
      grid({ where: { related: 'sheet', count: { gt: 0 } } }),
      'unreadable_filter',
    ],
    [
      'one inside another',
      grid({ where: { all: [{ related: 'sheet', count: { gt: 0 } }] } }),
      'unreadable_filter',
    ],
    [
      'a filter on a rollup whose value is a link',
      grid({ record_type: 'person', where: { field: 'last_doc', is_not: null } }),
      'unreadable_filter',
    ],
    [
      'a filter on what is not there',
      grid({ where: { field: 'note', is: 'source.note' } }),
      'unreadable_filter',
    ],
    // the list has no SQL for these, and would end in an error each time it is opened
    ...(
      [
        ['by another field of the record', { field: 'note', is: 'this.site_code' }],
        ['by several, one a field', { not: { field: 'note', in: ['a', 'this.site_code'] } }],
        ['by the record itself', { field: 'origin', is: 'this' }],
        ['by each linked record', { all: [{ each: 'origin', field: 'note', is: 'a' }] }],
        ['by what two lists share', { field: 'crew', shares: 'this.crew' }],
        ['by a moment without a zone', { field: 'created_at', gt: '2026-01-01T10:00:00' }],
        ['by a setting that is not there', { field: 'note', is: 'settings.nope' }],
      ] as const
    ).map(
      ([name, where]) =>
        [`a filter ${name}`, grid({ where }), 'unreadable_filter'] as [string, object, string],
    ),
    ['a filter that says nothing', grid({ where: {} }), 'unreadable_filter'],
    ['a filter that is null', grid({ where: null }), 'unreadable_filter'],
    ['a view of another module', grid({ module: 'jobs' }), 'other_module'],
    ['a view without a name', grid({ label: null }), 'no_name'],
    ['a view with an empty name', grid({ label: {} }), 'no_name'],
    ['a view whose name is no text', grid({ label: { tr: 'x', en: null } }), 'no_name'],
    ['numbers without a name', { ...dashboard('ghosts'), label: null }, 'no_name'],
  ])('%s: hidden from everyone, and told', (_name, view, reason) => {
    const seen = see(withView(view))
    expect(PEOPLE.filter(seen.by)).toEqual([])
    expect(seen.problems).toEqual([problem(reason)])
  })

  it('a tab that is not there', () => {
    const seen = see(change(BASE, { at: ['modules', 'papers', 'menu'], set: ['the_view'] }))
    expect(seen.by('owner')).toBe(false)
    expect(seen.problems).toEqual([problem('unknown_view')])
  })

  it('does not close the tab beside it', () => {
    const compiled = compileAccess(
      withView(
        { type: 'chart' },
        { at: ['views', 'good_view'], set: { label, module: 'papers', ...grid() } },
        { at: ['modules', 'papers', 'menu'], set: ['the_view', 'good_view'] },
      ),
    )
    const { modules } = menuOf(effectiveAccess(compiled, person(['boss'])), [])
    expect(modules.flatMap((m) => m.views.map(({ id }) => id))).toEqual(['good_view'])
  })

  it('in no menu: nobody asks, nothing is told', () => {
    const loose = { at: ['views', 'loose'], set: { type: 'chart', label, module: 'papers' } }
    expect(compileAccess(change(BASE, loose)).problems).toEqual([])
  })
})
