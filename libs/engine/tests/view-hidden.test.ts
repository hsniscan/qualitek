// What is closed to a person is not told by the table either (decision 0021 §4): the answer is the one of a table that
// was never written with the closed field. The other table of each case is written by hand.
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { ENTRY, JOINT, JOINT_VIEW, jointsOf, RECORDS, writerWith } from './entry-fixture.ts'
import { compileAccess, compileRecords, effectiveAccess, viewDefinition } from '../src/index.ts'
import type { ViewDefinition } from '../src/index.ts'
import { change, person, role } from './support.ts'
import { gone, JOINTS, returned, withoutField } from './tables/support.ts'
import {
  BASE,
  hiding,
  JOB_VIEW,
  named,
  OWNER,
  READS,
  RULE_FOR_DOCS,
  RULE_FOR_JOBS,
  shown,
  viewOf,
  withJobView,
} from './view-fixture.ts'

const without = (...gone: string[]): readonly unknown[] =>
  JOB_VIEW.columns.filter((column) => typeof column !== 'string' || !gone.includes(column))
const saved = (...names: string[]): object =>
  JOB_VIEW.saved_filters.filter(({ label }) => names.some((name) => label.en === `${name} en`))
const filters = (...gone: string[]): readonly string[] =>
  JOB_VIEW.filters.filter((path) => !gone.includes(path))
const cloneGroup = (...names: string[]): FixtureOp[] =>
  names.map((name) => ({
    at: ['record_types', 'job', 'field_groups', 'checks', 'fields', name],
    remove: true,
  }))

interface Case {
  readonly hidden: Readonly<Record<string, readonly string[]>>
  /** The table as it would be written if the field did not exist. */
  readonly view: object
  readonly more?: readonly FixtureOp[]
  /** Names that must be nowhere in the answer. */
  readonly names: readonly string[]
}

const NAME_AND_NICK = ['workers[0].name', 'workers[1].name', 'workers[1].nick', 'workers[2].name']

const CASES: Readonly<Record<string, Case>> = {
  'a column that is filtered, sorted and asked by a ready filter': {
    hidden: { job: ['cost'] },
    view: {
      // what is worked out from it goes with it
      columns: without('cost', 'double_cost'),
      filters: filters('cost'),
      sort: ['secret_order', 'job_no'],
      saved_filters: saved('noted ones'),
    },
    names: ['cost', 'dear ones'],
  },
  'a choice with a list only it uses': {
    hidden: { job: ['mood'] },
    view: { columns: without('mood'), filters: filters('mood') },
    names: ['mood', 'glad'],
  },
  'a filter that is no column': {
    hidden: { job: ['pace'] },
    view: { filters: filters('pace') },
    names: ['pace', 'slow'],
  },
  'an order that is no column': {
    hidden: { job: ['secret_order'] },
    view: { sort: ['-cost', 'job_no'] },
    names: ['secret_order'],
  },
  'a link with places': {
    hidden: { job: ['workers'] },
    view: { columns: without(...NAME_AND_NICK) },
    names: ['workers', 'night', 'second', 'nick'],
  },
  // with it gone the other column of the place stands alone, and its name must not say that there was one more
  'a field past a place that another column reads too': {
    hidden: { person: ['nick'] },
    view: { columns: without('workers[1].nick') },
    names: ['nick'],
  },
  'a field past a link': {
    hidden: { doc: ['title'] },
    view: { columns: without('doc.title') },
    names: ['title'],
  },
  'a field of a group that opens folded': {
    hidden: { job: ['checks.sheet_no'] },
    view: {},
    more: cloneGroup('sheet_no'),
    names: ['sheet_no'],
  },
  'a whole group': {
    hidden: { job: ['checks'] },
    view: { columns: JOB_VIEW.columns.filter((column) => typeof column === 'string') },
    names: ['checks', 'k1', 'first kind', 'result', 'only_first'],
  },
  'the state, and who did the steps': {
    hidden: { job: ['job_state'] },
    view: { columns: without('job_state', 'open_submitted_by'), filters: filters('job_state') },
    names: ['job_state', 'open_submitted_by', 'Job flow', 'open ones'],
  },
}

describe('a hidden field', () => {
  it.each(Object.entries(CASES))('%s', (_name, { hidden, view, more = [], names }) => {
    const answer = shown(withJobView({}, hiding(hidden)))
    expect(answer).toEqual(shown(withJobView(view, ...more)))
    // the order of everything too
    expect(JSON.stringify(answer)).toBe(JSON.stringify(shown(withJobView(view, ...more))))
    const text = JSON.stringify(answer)
    expect(names.filter((name) => text.includes(name))).toEqual([])
  })

  it('that every new record needs, and the view does not list', () => {
    const at = ['record_types', 'job', 'fields', 'pledge']
    const set = { type: 'choice', options: 'unused', required: true, label: named('pledge') }
    const answer = shown(withJobView({}, { at, set }, hiding({ job: ['pledge'] })))
    expect(JSON.stringify(answer)).toBe(JSON.stringify(shown(BASE)))
    // to whoever sees it and opens jobs it is a column; to whoever only reads them it is not told
    const open = withJobView({}, { at, set })
    expect(JSON.stringify(shown(open))).toMatch(/pledge.*nothing/)
    const reads = { job: ['read'], spot: ['read'], person: ['read'], doc: ['read'], call: ['read'] }
    const reader: FixtureOp = { at: ['roles', 'reader'], set: role({ records: reads }) }
    expect(JSON.stringify(shown(change(open, reader)))).toBe(
      JSON.stringify(shown(change(BASE, reader))),
    )
  })

  it('is looked for by names that are there when it is open', () => {
    const open = JSON.stringify(shown(BASE))
    const told = Object.values(CASES).flatMap(({ names }) => names)
    // what waits for a later part of the program is told to nobody
    expect(told.filter((name) => !open.includes(name))).toEqual(['open ones'])
  })

  it('leaves the ids of the other ready filters as they were', () => {
    const all = shown(BASE).saved
    expect(all.map(({ label }) => label['en'])).toEqual(['dear ones en', 'noted ones en'])
    expect(shown(withJobView({}, hiding({ job: ['cost'] }))).saved).toEqual([all[1]])
    // no number tells that one is missing
    expect(all.every(({ id }) => /^f_[0-9a-f]{12}$/.test(id))).toBe(true)
  })

  it.each<[string, object]>([
    [
      'beside others that are open',
      {
        all: [
          { field: 'cost', gt: 1 },
          { field: 'note', is: 'x' },
        ],
      },
    ],
    [
      'in one of two parts',
      { any: [{ field: 'note', is: 'x' }, { not: { field: 'cost', gt: 1 } }] },
    ],
  ])('takes a filter that names it %s', (_name, where) => {
    const saved_filters = [{ label: named('mixed'), where }]
    const closed = hiding({ job: ['cost'] })
    expect(shown(withJobView({ saved_filters })).saved).toHaveLength(1)
    expect(shown(withJobView({ saved_filters }, closed)).saved).toEqual([])
    // the filter of the table itself: then the table goes
    expect(viewOf(withJobView({ where }))).not.toBeNull()
    expect(viewOf(withJobView({ where }, closed))).toBeNull()
  })

  // the validator refuses such a role; an old definition may still have one
  it('that is the number of the records takes with it that there is one to find them by', () => {
    const closed = hiding({ job: ['job_no'] })
    const answer = shown(withJobView({}, closed))
    expect(answer).toEqual(shown(withJobView({ columns: without('job_no') }, closed)))
    expect(JSON.stringify(answer)).not.toMatch(/job_no|keyPlace/)
    expect(JSON.stringify(shown(BASE))).toMatch(/"key":true,"keyPlace":0/)
  })

  it('that no list names leaves the answer as it is', () => {
    const whole = shown(BASE)
    expect(shown(withJobView({}, hiding({ job: ['job_seq'] })))).toEqual(whole)
  })
})

// decision 0031, 6b-2, K30
describe('a column that was taken away', () => {
  const outside = (...hidden: string[]): FixtureOp => ({
    at: ['roles', 'outside'],
    set: role({
      ...{ label: named('outside'), party_kind: 'client' },
      records: { joint: ['read', 'update'], plan: ['read'], piece: ['read'], hand: ['read'] },
      ...(hidden.length === 0 ? {} : { hidden_fields: { joint: hidden } }),
    }),
  })
  const text = (definition: JsonObject, id = 'outside'): string =>
    JSON.stringify(shown(definition, [id], { view: 'joints' }))

  it.each([['span'], ['remarks'], ['ways']])(
    '%s is as one that never was: to whom it was closed, to whom it was open, to the house',
    (field) => {
      for (const base of [change(JOINTS, outside(field)), change(JOINTS, outside())]) {
        const away = gone(base, field)
        const never = withoutField(base, field) as JsonObject
        for (const id of ['outside', 'writer']) {
          expect(text(away, id)).toBe(text(never, id))
          expect(text(away, id)).not.toContain(field)
        }
      }
    },
  )

  it.each([['span'], ['remarks'], ['ways']])(
    '%s comes back closed where it was closed, and open where it was open',
    (field) => {
      const [closed, open] = [change(JOINTS, outside(field)), change(JOINTS, outside())]
      expect(text(returned(gone(closed, field), field))).toBe(text(closed))
      expect(text(closed)).not.toContain(field)
      expect(text(returned(gone(open, field), field))).toBe(text(open))
      expect(text(open)).toContain(field)
      // a role that was made meanwhile is told nothing
      const later = returned(change(gone(JOINTS, field), outside()), field)
      expect(text(later)).toBe(text(closed))
    },
  )
})

describe('how a table is arranged for everybody', () => {
  const ORDER = JOB_VIEW.columns.flatMap((one) =>
    typeof one === 'string' && one !== 'job_no' ? [one] : [],
  )
  const arranged = (order: readonly string[], hidden: readonly string[]): FixtureOp => ({
    at: ['views', 'job_table', 'layout'],
    set: { id: '0123456789ab', order, hidden },
  })
  const MOVED = ['mood', ...ORDER.filter((path) => path !== 'mood')]
  const closed = hiding({ job: ['cost'] })

  it('is said by its id alone, and by the order and the mark of the columns the person sees', () => {
    const view = shown(change(BASE, arranged(MOVED, ['note', 'cost'])))
    expect(shown(BASE).layout).toBeNull()
    expect(view.layout).toBe('0123456789ab')
    expect(view.columns.slice(0, 2).map(({ path }) => path)).toEqual(['job_no', 'mood'])
    expect(view.columns.flatMap(({ path, hidden }) => (hidden === true ? [path] : []))).toEqual([
      ...['note', 'cost'],
    ])
  })

  it('tells nothing of a name that is closed to the person or is no column any more (K41)', () => {
    const naming = change(BASE, closed, arranged(['gone', ...MOVED], ['cost', 'gone', 'note']))
    const never = change(
      BASE,
      closed,
      arranged(
        MOVED.filter((path) => path !== 'cost'),
        ['note'],
      ),
    )
    const [is, was] = [naming, never].map((definition) => JSON.stringify(shown(definition)))
    expect(is).toBe(was)
    expect(is).not.toMatch(/gone|"cost/u)
    // whoever sees it is told, so there was something to say
    expect(JSON.stringify(shown(change(BASE, arranged(MOVED, ['cost']))))).toContain('"cost"')
  })

  it('tells nothing of a column that was taken away, which keeps its name in it', () => {
    const all = shown(JOINTS, ['writer'], { view: 'joints' }).columns.map(({ path }) => path)
    const order = [
      'span',
      'zone',
      ...all.filter((path) => !['span', 'zone', 'grade'].includes(path)),
    ]
    const joints = (names: readonly string[], hidden: readonly string[]): FixtureOp => ({
      at: ['views', 'joints', 'layout'],
      set: { id: '0123456789ab', order: names, hidden },
    })
    const base = change(JOINTS, joints(order, ['span']))
    const away = gone(base, 'span')
    const never = change(withoutField(away, 'span') as JsonObject, joints(order.slice(1), []))
    const text = (definition: JsonObject): string =>
      JSON.stringify(shown(definition, ['writer'], { view: 'joints' }))
    expect(text(away)).toBe(text(never))
    expect(text(away)).not.toContain('span')
    expect(text(base)).toContain('span')
  })
})

describe('what a file is uploaded with', () => {
  const entry = (columns: object, more: object = {}): FixtureOp => ({
    at: ['imports', 'job_file'],
    set: {
      ...{ label: named('job file'), module: 'jobs', record_type: 'job', mode: 'upsert' },
      ...{ match: ['job_no'], columns, ...more },
    },
  })
  const uploader = (...hidden: string[]): FixtureOp => ({
    at: ['roles', 'reader'],
    set: role({
      records: { ...READS, job: [...READS.job, 'import'] },
      ...(hidden.length === 0 ? {} : { hidden_fields: { job: hidden } }),
    }),
  })
  const listing = withJobView({ imports: ['job_file'] })
  const HEADINGS = { 'JOB NO': 'job_no', COST: 'cost', PACE: 'secret_order', TEMPO: 'pace' }

  it.each([
    ['a column', 'cost', 'COST'],
    ['what the table only sorts by', 'secret_order', 'PACE'],
    ['a choice with its list', 'pace', 'TEMPO'],
  ])('does not name what is closed: %s', (_name, field, heading) => {
    const open = Object.fromEntries(Object.entries(HEADINGS).filter(([text]) => text !== heading))
    const answer = (columns: object, ...closed: string[]): string =>
      JSON.stringify(shown(change(listing, entry(columns), uploader(...closed))))
    const closed = answer(HEADINGS, field)
    expect(closed).toBe(answer(open, field))
    expect(closed).not.toContain(heading)
    expect(closed).not.toContain(`"${field}"`)
    expect(answer(HEADINGS)).toContain(heading)
    // nor what is not there at all
    expect(answer({ ...HEADINGS, LOST: 'no_such_field' })).toBe(answer(HEADINGS))
  })

  it('names what is decided together only as far as it is open', () => {
    const answer = (groups: readonly (readonly string[])[], ...closed: string[]): string =>
      JSON.stringify(
        shown(
          change(
            withJobView({ columns: ['job_no', 'cost', 'pace'], imports: ['job_file'] }),
            entry(HEADINGS),
            { at: ['record_types', 'job', 'decided_together'], set: groups },
            ...['cost', 'pace'].map((field): FixtureOp => ({
              at: ['record_types', 'job', 'fields', field, 'replace_by'],
              set: ['boss'],
            })),
            {
              at: ['roles', 'reader'],
              set: role({
                records: { ...READS, job: [...READS.job, 'import', 'update'] },
                ...(closed.length === 0 ? {} : { hidden_fields: { job: closed } }),
              }),
            },
          ),
        ),
      )
    expect(answer([['cost', 'pace']])).toContain('"together":["cost","pace"]')
    expect(answer([['cost', 'pace']], 'cost')).toBe(answer([], 'cost'))
  })

  it.each([['cost'], ['no_such_field']])(
    'is not there where the rows are found by %s, which is closed or gone',
    (field) => {
      const answer = (match: readonly string[]): ViewDefinition =>
        shown(change(listing, entry(HEADINGS, { match }), uploader('cost')))
      expect(answer(['job_no']).imports?.entries).toHaveLength(1)
      expect(answer(['job_no', field]).imports).toBeNull()
      expect(answer(['job_no', field])).toEqual(
        shown(change(withJobView({ imports: [] }), uploader('cost'))),
      )
    },
  )
})

describe('an entry for files that is closed', () => {
  it('is told neither by itself nor by the order of what the others fill', () => {
    const entry = (id: string, match: string, columns: object): FixtureOp => ({
      at: ['imports', id],
      set: {
        ...{ label: named(id), module: 'jobs', record_type: 'job', mode: 'update' },
        ...{ match: [match], columns: { KEY: match, ...columns } },
      },
    })
    const answer = (...imports: string[]): string =>
      JSON.stringify(
        shown(
          withJobView(
            { imports },
            entry('closed_file', 'cost', { TEMPO: 'pace', PACE: 'secret_order' }),
            entry('open_file', 'job_no', { PACE: 'secret_order', TEMPO: 'pace' }),
            {
              at: ['roles', 'reader'],
              set: role({
                records: { ...READS, job: ['read', 'import', 'update'] },
                hidden_fields: { job: ['cost'] },
              }),
            },
          ),
        ),
      )
    expect(answer('open_file')).toMatch(/open_file.*"others":\[\{"path":"secret_order"/)
    expect(answer('closed_file', 'open_file')).toBe(answer('open_file'))
  })
})

describe('a record type that is closed', () => {
  const readsNoDocs = { records: { job: ['read'], spot: ['read'], person: ['read'] } }
  const closed: FixtureOp = { at: ['roles', 'reader'], set: role(readsNoDocs) }

  it('is not named among those a rule is for, nor that one is left out', () => {
    const answer = shown(change(BASE, closed), ['reader'], { view: 'rule_table' })
    const onlyJobs = change(BASE, closed, { at: ['rules'], set: [RULE_FOR_JOBS] })
    expect(answer).toEqual(shown(onlyJobs, ['reader'], { view: 'rule_table' }))
    expect(answer.appliesTo).toEqual([named('job')])
    expect(JSON.stringify(answer)).not.toContain('doc type')
  })

  it('is not there at all when it is the only one, and the table still says that it waits', () => {
    const onlyDocs = change(BASE, closed, { at: ['rules'], set: [RULE_FOR_DOCS] })
    const answer = shown(onlyDocs, ['reader'], { view: 'rule_table' })
    expect(answer.waits).toBe('rules')
    expect('appliesTo' in answer).toBe(false)
  })

  it('takes the columns past a link to it, and the link stays', () => {
    const paths = shown(change(BASE, closed)).columns.map(({ path }) => path)
    expect(paths).toContain('doc')
    expect(paths).not.toContain('doc.title')
  })

  it('without the module of its type shows of a link only what names the record', () => {
    const modules = ['site', 'jobs']
    const past = change(BASE, {
      at: ['roles', 'reader'],
      set: role({ modules, records: { job: ['read'], doc: ['read'], person: ['read'] } }),
    })
    const paths = shown(past).columns.map(({ path }) => path)
    expect(paths).not.toContain('doc.title')
    expect(paths).toContain('workers[0].name')
  })
})

describe('rules that can be put to the records that stand', () => {
  const RULE = {
    ...{ id: 'notes', module: 'site', label: named('notes'), on: ['create'], record_type: 'job' },
    ...{ bulk: true, lookup: { table: 'spot', match: [] } },
    do: [{ set: 'note', to: 'lookup.place', row: { note_rule: 'spot_no' } }],
  }
  const keeps = (more: object = {}): FixtureOp => ({
    at: ['roles', 'reader'],
    set: role({ records: { job: ['read', 'update'], spot: ['read', 'create'] }, ...more }),
  })
  const tableOf = (rule: object, keeper: FixtureOp): object =>
    shown(
      change(
        BASE,
        {
          at: ['record_types', 'job', 'fields', 'note_rule'],
          set: { type: 'text', label: named('note_rule'), editable_by: [] },
        },
        { at: ['rules'], set: [rule] },
        keeper,
      ),
      ['reader'],
      { view: 'rule_table' },
    )

  it.each([['note'], ['note_rule']])(
    'are a table of rules that never are to whoever does not see %s, which is not named',
    (field) => {
      const closed = keeps({ hidden_fields: { job: [field] } })
      expect(tableOf(RULE, keeps())).toMatchObject({ fills: true })
      const answer = tableOf(RULE, closed)
      expect(answer).toEqual(tableOf({ ...RULE, bulk: false }, closed))
      expect(JSON.stringify(answer)).not.toMatch(/fills|note/u)
    },
  )
})

describe('deleting records', () => {
  const taking = (...actions: string[]): FixtureOp => ({
    at: ['roles', 'reader'],
    set: role({ records: { ...READS, job: actions } }),
  })
  const answerOf = (...ops: FixtureOp[]): ViewDefinition => shown(change(BASE, ...ops))

  it('is told to whoever may, and nothing else changes with it', () => {
    const [may, not] = [answerOf(taking('read', 'delete')), answerOf(taking('read'))]
    expect(may.bin).toBe(true)
    expect('bin' in not).toBe(false)
    expect({ ...not, bin: true }).toEqual(may)
  })

  it('of another type than the one of the table is not', () => {
    const elsewhere = { ...READS, doc: ['read', 'delete'] }
    const answer = answerOf({ at: ['roles', 'reader'], set: role({ records: elsewhere }) })
    expect(answer).toEqual(shown(BASE))
    expect(JSON.stringify(answer)).not.toContain('"bin"')
  })

  // what is hidden is in the record that goes as well; the page says nothing of it
  it('says nothing of a field that is hidden', () => {
    const closed = (view: object, ...hidden: string[]): ViewDefinition =>
      shown(
        withJobView(view, {
          at: ['roles', 'reader'],
          set: role({
            ...{ records: { ...READS, job: ['read', 'delete'] } },
            ...(hidden.length === 0 ? {} : { hidden_fields: { job: hidden } }),
          }),
        }),
      )
    const never = { columns: without('mood'), filters: filters('mood') }
    expect(closed({}, 'mood')).toEqual(closed(never, 'mood'))
    expect(closed({}, 'mood').bin).toBe(true)
  })

  it('is not told where nothing is written, as in an archived project', () => {
    const definition = change(BASE, taking('read', 'delete'))
    const access = effectiveAccess(compileAccess(definition), person(['reader']))
    const applied = compileRecords(definition).appliedTables
    expect('bin' in (viewDefinition(access, 'job_table', { applied })?.view ?? {})).toBe(false)
  })
})

describe('whose a record is', () => {
  it('is said by no cell where the company is closed: the other one of the row is no owner', () => {
    const { firm, ...others } = JOINT.fields
    const joint = (set: object): FixtureOp => ({ at: ['record_types', 'joint'], set })
    const fields = { ...others, firm: { ...firm, required: false } }
    const open = joint({ ...JOINT, fields })
    // as they would be written if the company did not exist
    const but = (all: object, name: string): object =>
      Object.fromEntries(Object.entries(all).filter(([key]) => key !== name))
    const party_access = but(JOINT.party_access, 'shared')
    const { new_row } = JOINT_VIEW
    const view = {
      ...JOINT_VIEW,
      columns: JOINT_VIEW.columns.filter((path) => path !== 'firm'),
      new_row: { ...new_row, carry: new_row.carry.filter((one) => one !== 'firm') },
    }
    const never = change(
      ENTRY,
      joint({ ...but(JOINT, 'party_field'), party_access, fields: others }),
      {
        at: ['views', 'joints'],
        set: view,
      },
    )
    const hidden = writerWith({ hidden_fields: { joint: ['firm'] } })
    const answer = JSON.stringify(jointsOf(change(ENTRY, open, hidden)))
    expect(answer).toBe(JSON.stringify(jointsOf(never)))
    expect(answer).toContain('"field":"tester"')
    expect(answer).not.toMatch(/"owner"|"shares"|firm/)
    expect(JSON.stringify(jointsOf(change(ENTRY, open)))).toContain('"owner":true')
  })
})

describe('a record that is opened from a cell', () => {
  const COMPANY = { type: 'party', label: named('second') }
  const records = { ...RECORDS, plan: ['read', 'create'] }
  const opener = (more: object = {}): FixtureOp => ({
    at: ['roles', 'writer'],
    set: role({ records, ...more }),
  })
  const answerOf = (...ops: FixtureOp[]): string => JSON.stringify(jointsOf(change(ENTRY, ...ops)))
  const withSecond: readonly FixtureOp[] = [
    { at: ['record_types', 'plan', 'fields', 'second'], set: COMPANY },
    { at: ['record_types', 'plan', 'party_access'], set: { field: 'second' } },
  ]

  it('is asked for no company that is closed: it is a type that never had one', () => {
    const answer = answerOf(...withSecond, opener({ hidden_fields: { plan: ['second'] } }))
    expect(answer).toBe(answerOf(opener()))
    expect(answer).toContain('"opens"')
    expect(answer).not.toContain('second')
    expect(answerOf(...withSecond, opener())).toContain('second')
  })

  it.each(['hidden_fields', 'readonly_fields'])(
    'is asked for nothing in %s that it would give to the row: it is a type that never had it',
    (list) => {
      const carry = (with_: readonly unknown[]): FixtureOp => ({
        ...{ at: ['views', 'joints', 'new_row', 'carry'], set: [{ field: 'plan', with: with_ }] },
      })
      const gives = [
        {
          at: ['record_types', 'plan', 'fields', 'colour_of_plan'],
          set: { type: 'choice', options: 'zones', label: named('colour_of_plan') },
        },
        carry(['piece', { field: 'zone', from: 'colour_of_plan' }]),
      ]
      const closed = opener({ [list]: { plan: ['colour_of_plan'] } })
      const [answer, never] = [
        answerOf(...gives, closed),
        answerOf(carry(['piece', 'zone']), opener()),
      ]
      if (list === 'hidden_fields') expect(answer).toBe(never)
      const plan = (from: string): unknown =>
        (JSON.parse(from) as ReturnType<typeof jointsOf>).columns.find(
          ({ path }) => path === 'plan',
        )?.write?.opens
      expect(plan(answer)).toEqual(plan(never))
      expect(JSON.stringify(plan(answerOf(...gives, opener())))).toContain('colour_of_plan')
    },
  )

  // the validator refuses such a role; an old definition may still have one
  it.each(['hidden_fields', 'readonly_fields'])(
    'is none where a needed field is in %s: it is a type the person opens nothing of',
    (list) => {
      const grade = { type: 'text', required: true, label: named('grade_of_plan') }
      const needed: FixtureOp = { at: ['record_types', 'plan', 'fields', 'grade'], set: grade }
      const closed = opener({ [list]: { plan: ['grade'] } })
      const onlyRead = opener({ records: RECORDS })
      expect(answerOf(needed, closed)).toBe(answerOf(needed, onlyRead))
      expect(answerOf(needed, closed)).not.toContain('grade_of_plan')
      expect(answerOf(needed, opener())).toContain('grade_of_plan')
    },
  )
})

describe('a table the person does not have', () => {
  it.each<[string, string, readonly string[]]>([
    ['that does not exist', 'no_such_table', ['reader']],
    ['that is in no menu', 'unlisted', ['reader']],
    ['of a module the person has not', 'rule_table', ['auditor_of_jobs']],
    ['of a type the person does not read', 'job_table', ['docs_only']],
    ['named like something every object has', 'constructor', ['reader']],
  ])('%s is the same nothing', (_name, view, roles) => {
    const definition = change(
      BASE,
      {
        at: ['roles', 'auditor_of_jobs'],
        set: role({ modules: ['jobs'], records: { job: ['read'], spot: ['read'] } }),
      },
      { at: ['roles', 'docs_only'], set: role({ records: { doc: ['read'] } }) },
    )
    expect(viewOf(definition, roles, { view })).toBeNull()
  })

  it('is one in a module the person has not, also when its records are open to them', () => {
    const elsewhere = change(
      BASE,
      { at: ['views', 'job_table', 'module'], set: 'site' },
      { at: ['modules', 'jobs', 'menu'], set: [] },
      { at: ['modules', 'site', 'menu'], set: ['job_table'] },
      { at: ['roles', 'of_jobs'], set: role({ modules: ['jobs'], records: { job: ['read'] } }) },
    )
    expect(viewOf(elsewhere)).not.toBeNull()
    expect(viewOf(elsewhere, ['of_jobs'])).toBeNull()
  })

  it('is one whose own filter gives a hidden field away', () => {
    const where = { field: 'cost', gt: 10 }
    expect(viewOf(withJobView({ where }))).not.toBeNull()
    expect(viewOf(withJobView({ where }, hiding({ job: ['cost'] })))).toBeNull()
  })

  it('is every table for somebody without a role, and none for the owner of the account', () => {
    expect(viewOf(BASE, [])).toBeNull()
    const whole = shown(BASE, [], { person: OWNER })
    expect(whole.columns).toHaveLength(shown(BASE).columns.length)
  })
})

describe('a person with two roles', () => {
  it('sees a column one of them shows, and is offered no filter that only some rows answer', () => {
    const definition = change(BASE, hiding({ job: ['mood'] }), {
      at: ['roles', 'own_jobs'],
      set: role({ party_scope: 'own', records: { job: ['read'] } }),
    })
    const mood = shown(definition, ['reader', 'own_jobs']).columns.find(
      ({ path }) => path === 'mood',
    )
    expect(mood).toBeDefined()
    expect([mood?.sort, mood?.filter]).toEqual([undefined, undefined])
    expect(shown(definition, ['reader', 'own_jobs']).filters).not.toContain('mood')
  })
})
