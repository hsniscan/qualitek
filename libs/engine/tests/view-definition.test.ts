// What a table is drawn from (decision 0021 §2, §4): names, headings, kinds of values, and what does not work yet. What
// is closed to a person is in view-hidden.test.ts, the tables of the ready roles in ready-roles-columns.test.ts.
import { describe, expect, it } from 'vitest'
import { validateDefinition } from '@qualitek/definition'
import {
  compileAccess,
  compileRecords,
  effectiveAccess,
  menuOf,
  viewDefinition,
} from '../src/index.ts'
import type { JsonObject } from '@qualitek/definition'
import { RUNS } from '../src/access/readiness.ts'
import { change, person, readRealDefinition, role } from './support.ts'
import {
  BASE,
  columnIn,
  JOB_VIEW,
  named,
  OWNER,
  RULE_FOR_JOBS,
  shown,
  withJobView,
} from './view-fixture.ts'

const view = shown(BASE)
const paths = (of: typeof view): string[] => of.columns.map(({ path }) => path)
const ALL_RUN = { computed: true, steps: true, rules: true, fills: true }

describe('the columns', () => {
  it('stand in the order of the view, a group taken apart item after item', () => {
    expect(paths(view)).toEqual([
      ...['job_no', 'note', 'cost', 'double_cost', 'mood', 'doc', 'doc.title'],
      ...['workers[0].name', 'workers[1].name', 'workers[1].nick', 'workers[2].name'],
      // the summary first, the others by id; only k1 has the last one
      ...['k1.result', 'k1.by', 'k1.only_first', 'k1.reason', 'k1.sheet_no'],
      ...['k2.result', 'k2.by', 'k2.reason', 'k2.sheet_no'],
      ...['job_state', 'open_submitted_by', 'call_count', 'created_at', 'updated_by'],
    ])
  })

  it('do not depend on the order of the keys of a stored definition', () => {
    const turned = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(turned)
      if (typeof value !== 'object' || value === null) return value
      return Object.fromEntries(
        Object.entries(value)
          .reverse()
          .map(([key, inner]) => [key, turned(inner)]),
      )
    }
    const stored = turned(BASE) as JsonObject
    expect(shown(stored)).toEqual(view)
    expect(paths(shown(stored))).toEqual(paths(view))
  })

  it('say what kind of value they have, its unit and its list', () => {
    expect(columnIn(view, 'job_no')).toEqual({
      path: 'job_no',
      ...{ label: named('job_no'), name: named('job_no') },
      ...{ type: 'text', frozen: true, sort: true, filter: true },
      ...{ key: true, keyPlace: 0 },
      write: { field: 'job_no', key: true, required: true, max: 500 },
    })
    const kinds = ['cost', 'double_cost', 'mood', 'doc', 'k1.only_first', 'job_state', 'call_count']
    expect(kinds.map((path) => columnIn(view, path).type)).toEqual([
      ...['number', 'computed', 'choice', 'link', 'number', 'state', 'number'],
    ])
    expect(columnIn(view, 'k1.only_first').unit).toBe('%')
    expect(columnIn(view, 'mood').list).toBe('moods')
    expect(view.lists).toEqual({
      moods: [
        { id: 'glad', label: named('glad'), active: true, color: 'green' },
        { id: 'sad', label: named('sad'), active: false },
      ],
      paces: [{ id: 'slow', label: named('slow'), active: true }],
    })
  })

  it('say what an empty one means, and the short name of an option, where the definition does', () => {
    const at = ['record_types', 'job', 'fields', 'mood', 'empty_label']
    const short = ['option_lists', 'moods', 'items', 1, 'short']
    const said = shown(change(BASE, { at, set: named('any mood') }, { at: short, set: named('g') }))
    expect(columnIn(said, 'mood').emptyLabel).toEqual(named('any mood'))
    expect(said.lists['moods']?.[0]).toMatchObject({ id: 'glad', short: named('g') })
    expect(columnIn(view, 'mood')).not.toHaveProperty('emptyLabel')
    // of a linked record nothing is said: it may not be there at all
    const past = change(BASE, {
      at: ['record_types', 'doc', 'fields', 'title', 'empty_label'],
      set: named('no title'),
    })
    expect(JSON.stringify(shown(past))).not.toContain('no title')
  })

  it('of a group have the item above them, and say whether they are seen while it is folded', () => {
    expect(columnIn(view, 'k1.result')).toEqual({
      path: 'k1.result',
      top: { id: 'checks.k1', label: { tr: 'k1', en: 'k1' }, short: named('first kind') },
      label: named('result'),
      name: { tr: 'k1, result tr', en: 'k1, result en' },
      ...{ type: 'text', summary: true, sort: true, filter: true },
      write: { field: 'checks.result', item: 'k1', required: false, max: 500 },
    })
    expect(columnIn(view, 'k2.reason')).toMatchObject({ top: { id: 'checks.k2' }, summary: false })
    // one that is written without a short name says none
    expect(columnIn(view, 'k2.reason').top).not.toHaveProperty('short')
    const open = shown(withJobView({ columns: ['job_no', 'group:checks', 'k1.result'] }))
    expect(open.columns.filter(({ summary }) => summary !== undefined)).toEqual([])
    const one = shown(withJobView({ columns: ['job_no', 'group:checks:k2'], frozen: [] }))
    expect(
      paths(one)
        .slice(1)
        .every((path) => path.startsWith('k2.')),
    ).toBe(true)
    expect(paths(one)).toHaveLength(5)
  })

  it('of the places of a link are named after the place', () => {
    const [first, second, , alone] = ['[0].name', '[1].name', '[1].nick', '[2].name'].map((rest) =>
      columnIn(view, `workers${rest}`),
    )
    expect(first).toMatchObject({
      label: named('first'),
      name: { tr: 'night tr, first tr', en: 'night en, first en' },
      top: { label: named('night') },
    })
    // two columns read the second place, so each says which field it is
    expect(second).toMatchObject({
      label: { en: 'second en, name en' },
      name: { en: 'night en, second en, name en' },
    })
    expect(columnIn(view, 'workers[1].nick').label['en']).toBe('second en, nick en')
    expect(first?.top?.id).toBe(second?.top?.id)
    expect(alone).toMatchObject({ label: named('alone'), name: named('alone') })
    expect(alone).not.toHaveProperty('top')
    // the place itself, without a field past it
    const place = columnIn(shown(withJobView({ columns: ['job_no', 'workers[1]'] })), 'workers[1]')
    expect(place).toMatchObject({ label: named('second'), type: 'link' })
  })

  it('past a link are named by the field, and by both where they stand alone', () => {
    expect(columnIn(view, 'doc.title')).toMatchObject({
      label: named('title'),
      name: { tr: 'doc tr, title tr', en: 'doc en, title en' },
    })
    const past = shown(withJobView({ columns: ['job_no', 'origin.k1.result'] }))
    expect(columnIn(past, 'origin.k1.result')).toMatchObject({
      label: { en: 'k1, result en' },
      name: { en: 'origin en, k1, result en' },
    })
    // the group is another record's: nothing beside it belongs under one heading with it
    expect(columnIn(past, 'origin.k1.result')).not.toHaveProperty('top')
  })

  it('the engine adds have words in both languages', () => {
    expect(columnIn(view, 'job_state').label).toEqual({
      tr: 'Job flow: şu anki hali',
      en: 'Job flow: how it stands now',
    })
    expect(columnIn(view, 'open_submitted_by').name).toEqual({
      tr: 'Open: gönderen',
      en: 'Open: submitted by',
    })
    expect(columnIn(view, 'created_at').label['tr']).toBe('Kaydın açılma zamanı')
  })

  it('another module added to the view stand at its end', () => {
    const extensions = [{ module: 'site', fields: ['pace', 'cost'], filters: ['note'] }]
    const more = shown(withJobView({ extensions }))
    expect(paths(more)).toEqual([...paths(view), 'pace'])
    expect(more.filters.at(-1)).toBe('note')
    expect(more.others?.map(({ path }) => path)).not.toContain('pace')
  })

  it('leave out a value nobody knows the source of', () => {
    const columns = ['job_no', 'who', 'origin.who', 'origin.note']
    const holds = change(withJobView({ columns, frozen: [] }), {
      at: ['record_types', 'job', 'fields', 'who'],
      set: { type: 'computed', label: named('who'), formula: { op: 'max', args: ['ghost'] } },
    })
    const compiled = compileAccess(holds)
    const access = effectiveAccess(compiled, person([], OWNER))
    const field = compiled.types.get('job')?.fields.get('who')
    const seen = paths(viewDefinition(access, 'job_table')?.view ?? view)
    // the two parts agree: what the projection never gives has no column
    expect(seen.includes('who')).toBe(field?.holds !== 'unresolved')
    expect(field?.holds).toBe('unresolved')
    // nor past a link
    expect(seen).toEqual(['job_no', 'origin.note'])
  })
})

describe('the search', () => {
  it('is offered where the records have a number, and nowhere else', () => {
    expect(view.search).toBe(true)
    const bare = change(BASE, { at: ['record_types', 'job', 'key'], remove: true })
    expect(shown(bare)).not.toHaveProperty('search')
  })

  it('is offered by the ready packages exactly where it can find something', () => {
    const definition = readRealDefinition()
    const compiled = compileAccess(definition)
    const { types } = compileRecords(definition)
    const all = [...compiled.tables.values()]
    for (const { id, recordType, hasNumber } of all)
      expect(hasNumber, id).toBe((types.get(recordType)?.key.length ?? 0) > 0)
    const without = all.filter(({ hasNumber }) => !hasNumber).map(({ id }) => id)
    expect(without.toSorted()).toEqual(['iso_draft_grid', 'penalty_grid', 'tp_documents_grid'])
  })
})

describe('sorting and filtering', () => {
  it('is offered where the list answers it', () => {
    const flags = (path: string): string => {
      const { sort, filter } = columnIn(view, path)
      return `${sort === true ? 'sort' : '-'} ${filter === true ? 'filter' : '-'}`
    }
    expect(['cost', 'mood', 'doc', 'created_at'].map(flags)).toEqual(Array(4).fill('sort filter'))
    // a person is found by the filter and has no place in an order
    expect(flags('updated_by')).toBe('- filter')
    expect(['double_cost', 'job_state', 'open_submitted_by', 'call_count'].map(flags)).toEqual(
      Array(4).fill('- -'),
    )
  })

  it('names the filters and the order in their own order, and tells of those that are no column', () => {
    // `readings` is a table, `job_state` waits
    expect(view.filters).toEqual(['cost', 'mood', 'origin', 'updated_by', 'pace'])
    expect(view.sort).toEqual([
      { path: 'cost', desc: true },
      { path: 'secret_order' },
      { path: 'job_no' },
    ])
    expect(view.others?.map(({ path }) => path)).toEqual(['origin', 'pace', 'secret_order'])
    expect(columnIn(view, 'secret_order')).toMatchObject({ type: 'number', unit: 'mm' })
    const plain = shown(withJobView({ filters: ['cost'], sort: ['job_no'] }))
    expect(plain).not.toHaveProperty('others')
  })

  it('by who changed a record last is not offered to a narrow role', () => {
    const own = change(BASE, {
      at: ['roles', 'own_jobs'],
      set: role({ party_scope: 'own', records: { job: ['read'], person: ['read'] } }),
    })
    const narrow = shown(own, ['own_jobs'])
    expect(columnIn(narrow, 'updated_by')).not.toHaveProperty('filter')
    expect(narrow.filters).not.toContain('updated_by')
    const columns = ['job_no', 'origin.updated_by', 'origin.note']
    const past = withJobView(
      { columns, filters: columns },
      { at: ['roles', 'own_jobs'], set: role({ party_scope: 'own', records: { job: ['read'] } }) },
    )
    expect(shown(past, ['own_jobs']).filters).toEqual(['job_no', 'origin.note'])
    expect(shown(past).filters).toEqual(columns)
    const mine = { id: 'mine', label: named('mine'), where: { field: 'updated_by', is_not: null } }
    const ready = withJobView(
      { saved_filters: [mine] },
      { at: ['roles', 'own_jobs'], set: role({ party_scope: 'own', records: { job: ['read'] } }) },
    )
    expect([shown(ready, ['own_jobs']).saved, shown(ready).saved]).toEqual([
      [],
      [{ id: 'mine', label: named('mine') }],
    ])
  })
})

describe('the ready filters', () => {
  it('go by their own id, or by one that follows from what they say', () => {
    const [dear, noted] = JOB_VIEW.saved_filters
    const ids = (saved_filters: readonly object[]): string[] =>
      shown(withJobView({ saved_filters })).saved.map(({ id }) => id)
    const [first = '', second = ''] = ids([dear, noted])
    expect(first).toMatch(/^f_[0-9a-f]{12}$/)
    expect(ids([noted, dear])).toEqual([second, first])
    // keys in another order say the same; another word is another filter
    const { label, where } = dear
    expect(ids([{ where, label }])).toEqual([first])
    expect(ids([{ label, where: { field: 'cost', gt: 101 } }])).not.toContain(first)
    expect(ids([{ label: named('dear'), where }])).not.toContain(first)
    expect(ids([{ id: 'dear', label, where }])).toEqual(['dear'])
    expect(ids([dear, dear])).toEqual([first])
    // the condition itself is not sent
    expect(JSON.stringify(shown(BASE).saved)).not.toContain('where')
  })
})

describe('what the definition says and nobody gets', () => {
  const problemsOf = (view: object): readonly unknown[] => compileAccess(withJobView(view)).problems
  const lost = (part: string, reason: string): object => ({
    ...{ kind: 'view_part_unresolved', module: 'jobs', view: 'job_table' },
    ...{ part, reason },
  })
  const field = (part: string): object => lost(part, 'unknown_field')

  it('is nothing in a definition that holds together', () => {
    expect(compileAccess(BASE).problems).toEqual([])
    expect(compileAccess(readRealDefinition()).problems).toEqual([])
  })

  it('is told of a column, also of a group and of what another module added', () => {
    const columns = [
      ...['job_no', 'nope', 'doc.nope', 'workers[1].nope', 'k1.nope', 3],
      ...['group:nope', 'group:checks:k9', { group: 'none', summary: [] }],
      { group: 'checks', summary: ['result', 'gone'] },
    ]
    const extensions = [{ module: 'site', fields: ['pace', 'added'], filters: ['asked'] }]
    const view = { columns, extensions }
    expect(problemsOf(view)).toEqual([
      // a place has no id of its own: the field is named without it
      ...['nope', 'doc.nope', 'workers.nope', 'k1.nope'].map((path) => field(`columns: ${path}`)),
      ...[field('columns'), field('columns: nope'), field('columns: checks.k9')],
      ...[field('columns: none'), field('columns: checks.gone'), field('columns: added')],
      field('filters: asked'),
    ])
    // the person is told nothing, and has the rest
    const seen = shown(withJobView(view))
    expect(paths(seen).filter((path) => !path.startsWith('k'))).toEqual(['job_no', 'pace'])
    expect(JSON.stringify(seen)).not.toMatch(/nope|none|gone|added|asked/)
  })

  it('is told of a filter and of an order', () => {
    const view = { filters: ['cost', 'nope', 'pace'], sort: ['-gone', 'job_no'] }
    expect(problemsOf(view)).toEqual([field('filters: nope'), field('sort: gone')])
    // a place of a link without numbers is asked for by nobody
    expect(problemsOf({ columns: ['job_no', 'crew[0].name'] })).toEqual([
      field('columns: crew.name'),
    ])
    expect(shown(withJobView(view))).toMatchObject({
      ...{ filters: ['cost', 'pace'], sort: [{ path: 'job_no' }] },
    })
  })

  it('is told of a ready filter whose condition cannot be read, by its id', () => {
    const [dear] = JOB_VIEW.saved_filters
    const saved_filters = [
      { id: 'of_others', label: named('a'), where: { related: 'doc', where: {} } },
      { id: 'of_nothing', label: named('b'), where: { field: 'nope', is: 1 } },
      { id: 'half', label: named('c'), where: { any: [dear.where, { field: 'nope', is: 1 }] } },
      { id: 'of_itself', label: named('e'), where: { field: 'cost', gt: 'this.pace' } },
      { label: named('d') },
      dear,
    ]
    const problems = problemsOf({ saved_filters })
    expect(problems.slice(0, 4)).toEqual(
      ['of_others', 'of_nothing', 'half', 'of_itself'].map((id) =>
        lost(`saved_filters: ${id}`, 'unreadable_filter'),
      ),
    )
    expect(problems).toHaveLength(5)
    expect(problems[4]).toMatchObject({
      part: expect.stringMatching(/^saved_filters: f_[0-9a-f]{12}$/) as unknown,
    })
    expect(shown(withJobView({ saved_filters })).saved).toHaveLength(1)
  })
})

describe('what does not work yet', () => {
  it('is said of a column by the part its value waits for, also past a link', () => {
    const later = (path: string): unknown => columnIn(view, path).later
    expect(['double_cost', 'call_count', 'k1.sheet_no'].map(later)).toEqual(
      Array(3).fill('computed'),
    )
    expect(['job_state', 'open_submitted_by'].map(later)).toEqual(['steps', 'steps'])
    expect(['cost', 'created_at', 'workers[0].name'].map(later)).toEqual(Array(3).fill(undefined))
    const columns = ['job_no', 'origin.job_state', 'origin.double_cost', 'job_seq']
    const past = shown(withJobView({ columns }))
    expect(past.columns.map((column) => column.later)).toEqual([
      undefined,
      'steps',
      'computed',
      // the engine counts already
      undefined,
    ])
  })

  const STEPS = { field: 'job_state', in: [null, 'open:rejected'] }

  it('is said of a table that is filtered by steps, of a table of rules and of no other', () => {
    expect(view.waits).toBeNull()
    expect(shown(withJobView({ where: STEPS })).waits).toBe('steps')
    expect(shown(withJobView({ where: { not: { all: [STEPS] } } })).waits).toBe('steps')
    expect(shown(withJobView({ where: { field: 'cost', gt: 1 } })).waits).toBeNull()
    // what is worked out or gathered is empty on every record: the list is not what it says it is
    for (const field of ['double_cost', 'call_count', 'origin.double_cost'])
      expect(shown(withJobView({ where: { field, gt: 1 } })).waits, field).toBe('computed')
    const both = { any: [{ field: 'call_count', gt: 1 }, STEPS] }
    expect(shown(withJobView({ where: both })).waits).toBe('steps')
    const rules = shown(BASE, ['reader'], { view: 'rule_table' })
    expect(rules).toMatchObject({ waits: 'rules', appliesTo: [named('job'), named('doc type')] })
    const none = change(BASE, { at: ['rules'], set: [{ ...RULE_FOR_JOBS, lookup: undefined }] })
    expect(shown(none, ['reader'], { view: 'rule_table' }).waits).toBeNull()
  })

  it('names a record type once, however many rules fill it in', () => {
    const twice = change(BASE, {
      at: ['rules'],
      set: [RULE_FOR_JOBS, { ...RULE_FOR_JOBS, id: 'again' }],
    })
    expect(shown(twice, ['reader'], { view: 'rule_table' }).appliesTo).toEqual([named('job')])
  })

  it('is gone when the part has come, each by itself', () => {
    const asks = withJobView({ where: STEPS })
    const all = shown(asks, ['reader'], { runs: ALL_RUN })
    expect(all.waits).toBeNull()
    expect(all.columns.filter(({ later }) => later !== undefined)).toEqual([])
    expect(all.saved).toHaveLength(4)
    expect(all.filters).toContain('job_state')
    expect(columnIn(all, 'job_state').filter).toBe(true)
    const steps = shown(asks, ['reader'], { runs: { ...RUNS, steps: true } })
    expect([steps.waits, columnIn(steps, 'call_count').later]).toEqual([null, 'computed'])
    const computed = shown(asks, ['reader'], { runs: { ...RUNS, computed: true } })
    expect([computed.waits, columnIn(computed, 'job_state').later]).toEqual(['steps', 'steps'])
    const counted = withJobView({ where: { any: [{ field: 'call_count', gt: 1 }, STEPS] } })
    const waits = (runs: typeof RUNS): unknown => shown(counted, ['reader'], { runs }).waits
    expect(waits({ ...RUNS, steps: true })).toBe('computed')
    expect(waits({ ...RUNS, steps: true, computed: true })).toBeNull()
    const rules = { view: 'rule_table', runs: { ...RUNS, rules: true } }
    const running = shown(BASE, ['reader'], rules)
    expect(running.waits).toBeNull()
    expect(running).not.toHaveProperty('appliesTo')
  })

  it('says that rules run on what is written, once every rule of the table does, archived or not', () => {
    const of = (...applied: string[]): unknown =>
      shown(BASE, ['reader'], { view: 'rule_table', applied: new Set(applied) }).waits
    const type = shown(BASE, ['reader'], { view: 'rule_table' }).recordType
    expect([of(), of('other'), of(type)]).toEqual(['rules', 'rules', 'standing'])
    const own = { view: 'rule_table', applied: new Set([type]) }
    expect(shown(BASE, ['reader'], own)).toHaveProperty('appliesTo')
    expect(shown(BASE, ['reader'], { ...own, runs: { ...RUNS, fills: false } }).waits).toBe('rules')
    expect(shown(BASE, ['reader'], { ...own, runs: { ...RUNS, rules: true } }).waits).toBeNull()
  })

  it('is all but the rules that write what they look up today', () => {
    expect(RUNS).toEqual({ computed: false, steps: false, rules: false, fills: true })
  })
})

describe('the tables of the ready packages', () => {
  const real = readRealDefinition()
  const access = effectiveAccess(compileAccess(real), person([], OWNER))
  const grids = menuOf(access, []).modules.flatMap(({ views }) =>
    views.filter(({ type }) => type === 'grid'),
  )
  const tables = grids.map(({ id }) => [id, viewDefinition(access, id)?.view] as const)

  it('are thirty, each with every column the view lists and a name in both languages', () => {
    expect(tables).toHaveLength(30)
    for (const [id, table] of tables) {
      expect(table?.columns.length, id).toBeGreaterThan(1)
      for (const { path, label, name } of [...(table?.columns ?? []), ...(table?.others ?? [])]) {
        const texts = [label, name].flatMap((text) => [text['tr'] ?? '', text['en'] ?? ''])
        expect(
          texts.filter((text) => text.trim() === ''),
          `${id} ${path}`,
        ).toEqual([])
      }
      const names = (table?.columns ?? []).map(({ name }) => name['tr'])
      expect(new Set(names).size, id).toBe(names.length)
    }
  })

  it('name the option list of every choice', () => {
    for (const [id, table] of tables)
      for (const { path, type, list } of table?.columns ?? [])
        if (type === 'choice') expect(table?.lists[list ?? ''], `${id} ${path}`).toBeDefined()
  })

  it('say where the steps and the rules are missing', () => {
    const waiting = tables.filter(([, table]) => table?.waits !== null)
    expect(waiting.map(([id, table]) => `${id} ${String(table?.waits)}`)).toEqual([
      'fitup_submit_grid steps',
      'weld_submit_grid steps',
      'ndt_rules_grid rules',
    ])
    expect(tables.find(([id]) => id === 'ndt_rules_grid')?.[1]?.appliesTo).toEqual([
      { tr: 'Weld', en: 'Weld' },
    ])
  })

  it('come from a definition the validator lets through', () => {
    expect(validateDefinition(real)).toEqual([])
  })
})
