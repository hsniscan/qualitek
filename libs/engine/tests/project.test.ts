// The projection of a response (decision 0014 §5, §6, §9): a hidden field is not in it at all, linked records pass
// their own scope, a field closed on this row says so, and what the definition does not know never leaves.
import { describe, expect, it } from 'vitest'
import { rowMarks } from '../src/access/row-marks.ts'
import { createProjector } from '../src/access/project.ts'
import type { ProjectedRecord, RecordRow } from '../src/access/project.ts'
import { Told } from '../src/access/told.ts'
import { compileAccess, effectiveAccess, rowViews } from '../src/index.ts'
import type { Access, LinkCell } from '../src/index.ts'
import {
  as,
  change,
  DEFINITION,
  EXTRA_IN_GROUP,
  owner,
  person,
  readMarks,
  role,
  US,
} from './support.ts'
import type { Marks } from './support.ts'

const ALL: Marks = [true]

const linked = (id: string, key: string, marks: Marks, more: object = {}): object => ({
  id,
  key,
  marks,
  ...more,
})

const JOB: RecordRow = {
  id: 'job-1',
  version: 7,
  key: 'J-1',
  values: {
    job_no: 'J-1',
    owner: new Told({ id: US, name: 'Us' }),
    note: 'seen by most',
    cost: 100,
    double_cost: 200,
    cost_note: 'dear',
    done: null,
    created_by: new Told({ other: true }),
    job_state: 'open:pending',
    checks: {
      k1: { result: 'bad', reason: 'crack', sheet_no: 'S-1' },
      k2: { result: 'ok', sheet_no: null },
    },
    readings: [
      { row: 'r1', values: { point: 'a', value: 1 } },
      { row: 'r2', values: { point: 'b', value: 2 } },
    ],
    crew: [
      linked('p-1', 'Person 1', ALL, { through: { hours: 8, remark: 'day' } }),
      linked('p-2', 'Person 2', [false], { through: { hours: 9, remark: 'SECRET' } }),
    ],
    doc: [linked('d-1', 'D-1', ALL, { values: { title: 'Title' } })],
    left_over: 'LEFT OVER', // a field of an older version of the definition
  },
}

type See = 'read' | 'export'
/** What the link fields of these rows point to. */
const TARGETS: Readonly<Record<string, string>> = {
  crew: 'person',
  by: 'person',
  places: 'person',
  doc: 'doc',
  last_doc: 'doc',
  origin: 'job',
}

/** The row with the marks of its linked records made for the person, as the row filter does. */
function bound(access: Access, row: RecordRow, action: See = 'read'): RecordRow {
  const bind = (v: unknown, name: string): unknown => {
    if (Array.isArray(v)) return v.map((x) => bind(x, name))
    if (typeof v !== 'object' || v === null || v instanceof Told) return v
    const out = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, bind(x, k)]))
    const grant = access.reference(TARGETS[name] ?? '', action)
    const { marks, id = '' } = v as { marks?: Marks; id?: string }
    return marks === undefined || (marks as unknown) === null || grant === null
      ? out
      : { ...out, marks: rowMarks(grant, marks, id) }
  }
  return { ...row, values: bind(row.values, '') as RecordRow['values'] }
}

const project = (
  access: Access,
  row: RecordRow = JOB,
  marks: Marks = ALL,
  type = 'job',
  action: See = 'read',
): ProjectedRecord | null => {
  const grant = access.record(type, action)
  if (grant === null) return null
  return createProjector(access, grant)(bound(access, row, action), rowMarks(grant, marks, row.id))
}

describe('fields', () => {
  it('shows everything of the definition to a role that hides nothing, and nothing else', () => {
    const out = project(as('boss'))
    expect(out).toMatchObject({ id: 'job-1', version: 7, key: 'J-1', closed: [] })
    expect(Object.keys(out?.values ?? {}).sort()).toEqual(
      Object.keys(JOB.values)
        .filter((k) => k !== 'left_over')
        .sort(),
    )
    expect(out?.values['checks']).toEqual(JOB.values['checks'])
    expect(out?.values['readings']).toEqual(JOB.values['readings'])
    expect(out?.values['done']).toBeNull()
    expect(JSON.stringify(out)).not.toContain('LEFT OVER')
  })

  it('leaves a hidden field out, name and empty value too', () => {
    const { values } = project(as('sub')) ?? { values: {} }
    for (const name of ['cost', 'double_cost', 'cost_note'])
      expect(name in values, name).toBe(false)
    expect(values).toMatchObject({ note: 'seen by most', done: null })
    const text = JSON.stringify(project(as('sub')))
    for (const word of ['cost', 'hours', 'dear', 'null,"hours']) expect(text).not.toContain(word)
  })

  it('leaves parts out inside groups, tables and links', () => {
    const { values } = project(as('lab')) ?? { values: {} }
    expect(values).toEqual({
      job_no: 'J-1',
      owner: { id: US, name: 'Us' },
      note: 'seen by most',
      checks: { k1: { result: 'bad' }, k2: { result: 'ok' } },
      readings: [
        { row: 'r1', values: { value: 1 } },
        { row: 'r2', values: { value: 2 } },
      ],
      crew: { items: [], hasHidden: true }, // lab may not read persons at all
    })
  })

  it('always gives id and version, also when the role lists what it sees', () => {
    expect(project(as('lab'))).toMatchObject({ id: 'job-1', version: 7, key: 'J-1' })
  })

  it('drops an item the group does not have and a value of the wrong shape', () => {
    const values = {
      checks: { k1: { result: 'ok', more: 'SECRET' }, gone: { result: 'SECRET' }, k2: 'SECRET' },
      readings: { value: 'SECRET' },
      owner: 'SECRET',
      created_by: { id: 'SECRET', name: 'SECRET' },
      crew: 'SECRET',
      doc: [{ id: 'd-9', key: 'SECRET' }],
    }
    expect(project(as('boss'), { ...JOB, values })?.values).toEqual({
      checks: { k1: { result: 'ok' } },
      // whoever they are, nobody has said that they may be told
      owner: null,
      created_by: null,
      crew: { items: [], hasHidden: true },
      doc: { items: [], hasHidden: true },
    })
  })

  it('does not change the row it was given', () => {
    const access = as('sub')
    const grant = access.record('job', 'read')
    if (grant === null) throw new Error('no grant')
    const [row, before] = [bound(access, JOB), bound(access, structuredClone(JOB))]
    createProjector(access, grant)(row, rowMarks(grant, ALL, JOB.id))
    expect(row).toEqual(before)
  })
})

describe('rows and permits', () => {
  it('a row no permit covers gives nothing', () => {
    for (const marks of [[], [false], [[]], [[{ way: 9, whole: true }]]] as Marks[])
      expect(project(as('sub'), JOB, marks), JSON.stringify(marks)).toBeNull()
    // without a grant there is nothing to make a projector of
    expect(as('sub').record('proof', 'read')).toBeNull()
    expect(as('linker').record('job', 'read')).toBeNull()
  })

  it('a field is seen when one of the permits that cover the row shows it', () => {
    // maker (own) hides nothing, viewer (all) hides note
    const access = as('viewer', 'maker')
    expect(access.record('job', 'read')?.permits.map((p) => p.role)).toEqual(['maker', 'viewer'])
    expect(project(access, JOB, [true, true])?.values['note']).toBe('seen by most')
    expect('note' in (project(access, JOB, [false, true])?.values ?? {})).toBe(false)
    // the scope of viewer is 'all': without a mark of its own it covers the row
    expect(project(access, JOB, [])?.values['cost']).toBe(100)
    expect(project(access, JOB, [false, true])?.values['cost']).toBe(100)
    // the row filter says no to it for one reason: the row is deleted or of another type
    expect(project(access, JOB, [false, false])).toBeNull()
  })

  it('the account owner sees every field', () => {
    expect(project(owner)?.values['cost']).toBe(100)
  })
})

describe('an export', () => {
  const records = { job: ['read', 'export'], doc: ['read'] }
  const compiled = compileAccess(
    change(
      DEFINITION,
      { at: ['roles', 'seer'], set: role({ records: { job: ['read'], doc: ['read'] } }) },
      { at: ['roles', 'taker'], set: role({ records, hidden_fields: { job: ['cost'] } }) },
    ),
  )
  const both = effectiveAccess(compiled, person(['seer', 'taker']))
  const shown = (row: RecordRow, action: See): unknown =>
    project(both, row, [true, true], 'job', action)?.values

  it('does not put the export of one role together with what another one reads', () => {
    expect(shown({ ...JOB, values: { cost: 1, note: 'n' } }, 'read')).toEqual({
      cost: 1,
      note: 'n',
    })
    expect(shown({ ...JOB, values: { cost: 1, note: 'n' } }, 'export')).toEqual({ note: 'n' })
  })

  it('nor on a linked record: without its export only the key is given', () => {
    const origin = [linked('j-2', 'J-2', ALL, { values: { job_no: 'J-2', cost: 5, note: 'n' } })]
    const doc = [linked('d-1', 'D-1', ALL, { values: { doc_no: 'D-1', title: 'T' } })]
    const row = { ...JOB, values: { origin, doc } }
    const cell = (id: string, key: string, values: object): object => ({
      items: [{ id, key, values }],
      hasHidden: false,
    })
    expect(shown(row, 'read')).toEqual({
      origin: cell('j-2', 'J-2', { job_no: 'J-2', cost: 5, note: 'n' }),
      doc: cell('d-1', 'D-1', { doc_no: 'D-1', title: 'T' }),
    })
    expect(shown(row, 'export')).toEqual({
      origin: cell('j-2', 'J-2', { job_no: 'J-2', note: 'n' }),
      doc: cell('d-1', 'D-1', { doc_no: 'D-1' }),
    })
  })

  it('reads no marks of another row, nor for a linked record', () => {
    const access = as('boss')
    const [grant, docs] = [access.record('job', 'read'), access.reference('doc')]
    if (grant === null || docs === null) throw new Error('no grant')
    const projectRow = createProjector(access, grant)
    const other = rowMarks(grant, ALL, 'job-2')
    expect(() => projectRow(bound(access, JOB), other)).toThrow('marks of another row')
    const doc = [{ id: 'd-1', key: 'D-1', marks: rowMarks(docs, ALL, 'd-2') }]
    const row = { ...JOB, values: { doc } }
    expect(() => projectRow(row, rowMarks(grant, ALL, JOB.id))).toThrow('marks of another row')
  })

  it('reads no marks made for another grant, also when types are worked around', () => {
    const [read, exported] = [both.record('job', 'read'), both.record('job', 'export')]
    if (read === null || exported === null) throw new Error('no grant')
    // @ts-expect-error the marks of the export are not those of the reading
    expect(() => rowViews(read)(rowMarks(exported, ALL, JOB.id))).toThrow(/another grant/u)
    // @ts-expect-error nor the other way round
    expect(() => createProjector(both, exported)(JOB, rowMarks(read, ALL, JOB.id))).toThrow(
      /another grant/u,
    )
    const sheet = as('boss').record('sheet', 'read')
    if (sheet === null) throw new Error('no grant')
    // the same action on another type is caught when it runs
    expect(() => rowViews(read)(rowMarks(sheet, ALL, JOB.id))).toThrow(/another grant/u)
    // so are linked rows, whose type the compiler does not know
    const doc = [{ id: 'd-1', key: 'D-1', marks: rowMarks(read, ALL, 'd-1') }]
    const row = { ...JOB, values: { doc } }
    expect(() => createProjector(both, read)(row, readMarks(both, 'job', ALL, JOB.id))).toThrow(
      /another grant/u,
    )
  })
})

describe('a field named id', () => {
  const text = { type: 'text', label: { tr: 'x', en: 'x' } }
  const d = change(
    DEFINITION,
    { at: ['record_types', 'job', 'fields', 'readings', 'columns', 'id'], set: text },
    { at: ['record_types', 'job', 'fields', 'crew', 'through', 'id'], set: text },
    { at: ['record_types', 'job', 'field_groups', 'checks', 'fields', 'id'], set: text },
  )
  const access = effectiveAccess(compileAccess(d), person(['boss']))

  it('is kept in a table, a link and a group, and left out only beside the id of the record', () => {
    const crew = [linked('p-1', 'P', ALL, { through: { id: 't' }, values: { id: 'x', name: 'N' } })]
    const values = {
      id: 'x',
      readings: [
        { row: 'r1', values: { id: 'c', point: 'p' } },
        { id: 'c', point: 'no row' },
      ],
      crew,
      checks: { k1: { id: 'g' } },
    }
    expect(project(access, { ...JOB, values })?.values).toEqual({
      readings: [{ row: 'r1', values: { id: 'c', point: 'p' } }],
      crew: {
        items: [{ id: 'p-1', key: 'P', through: { id: 't' }, values: { name: 'N' } }],
        hasHidden: false,
      },
      checks: { k1: { id: 'g' } },
    })
  })
})

describe('linked records', () => {
  const crew = (access: Access): LinkCell => project(access)?.values['crew'] as LinkCell

  it('drops a target outside the scope with its extra fields and says only that there is one', () => {
    expect(crew(as('sub'))).toEqual({
      items: [{ id: 'p-1', key: 'Person 1', through: { remark: 'day' } }],
      hasHidden: true,
    })
    expect(JSON.stringify(project(as('sub')))).not.toMatch(/p-2|Person 2|SECRET/u)
  })

  it('says nothing is hidden when nothing is', () => {
    const row = { ...JOB, values: { crew: [linked('p-1', 'Person 1', ALL)], doc: [] } }
    expect(project(as('sub'), row)?.values).toEqual({
      crew: { items: [{ id: 'p-1', key: 'Person 1' }], hasHidden: false },
      doc: { items: [], hasHidden: false },
    })
  })

  it('gives a value read through a link only when the target shows it', () => {
    const doc = [
      linked('d-1', 'D-1', ALL, {
        values: { title: 'Title', holder: new Told({ id: US, name: 'Us' }), x: 'SECRET' },
      }),
    ]
    const row = { ...JOB, values: { doc } }
    const item = { id: 'd-1', key: 'D-1' }
    expect(project(as('sub'), row)?.values['doc']).toEqual({
      items: [{ ...item, values: { title: 'Title', holder: { id: US, name: 'Us' } } }],
      hasHidden: false,
    })
    const d = change(DEFINITION, { at: ['roles', 'sub', 'hidden_fields', 'doc'], set: ['title'] })
    const access = effectiveAccess(compileAccess(d), person(['sub']))
    expect(project(access, row)?.values['doc']).toEqual({
      items: [{ ...item, values: { holder: { id: US, name: 'Us' } } }],
      hasHidden: false,
    })
  })

  it('without the module of the target only its key is given', () => {
    const set = role({ modules: ['jobs'], records: { job: ['read'], doc: ['read'] } })
    const compiled = compileAccess(change(DEFINITION, { at: ['roles', 'made'], set }))
    const doc = [linked('d-1', 'D-1', ALL, { values: { doc_no: 'D-1', title: 'SECRET' } })]
    const out = project(effectiveAccess(compiled, person(['made'])), { ...JOB, values: { doc } })
    expect(out?.values['doc']).toEqual({
      items: [{ id: 'd-1', key: 'D-1', values: { doc_no: 'D-1' } }],
      hasHidden: false,
    })
  })

  it('a rollup whose value is a link passes the scope of the target', () => {
    const last_doc = [linked('d-1', 'D-1', [false])]
    const row = { ...JOB, values: { name: 'N', last_doc } }
    expect(project(as('sub'), row, ALL, 'person')?.values).toEqual({
      name: 'N',
      last_doc: { items: [], hasHidden: true },
    })
  })

  it('a link inside a group passes it too, with its extra fields in an older definition', () => {
    const old = effectiveAccess(compileAccess(change(DEFINITION, EXTRA_IN_GROUP)), person(['sub']))
    const by = [
      linked('p-1', 'Person 1', ALL, { through: { mark: 'x', more: 'SECRET' } }),
      linked('p-2', 'SECRET', [false]),
    ]
    const row = { ...JOB, values: { checks: { k1: { by } } } }
    expect(project(old, row)?.values).toEqual({
      checks: {
        k1: {
          by: { items: [{ id: 'p-1', key: 'Person 1', through: { mark: 'x' } }], hasHidden: true },
        },
      },
    })
  })
})

describe('a link says of itself', () => {
  const places = { type: 'link', label: { tr: 'x', en: 'x' }, to: 'person' }
  const compiled = compileAccess(
    change(DEFINITION, {
      at: ['record_types', 'job', 'fields', 'places'],
      set: { ...places, many: true, max: 4, slots: true },
    }),
  )
  const of = (role: string): Access => effectiveAccess(compiled, person([role]))
  const cellOf = (access: Access, field: string, rows: readonly object[]): unknown =>
    project(access, { ...JOB, values: { [field]: rows } })?.values[field]
  const seen = { link: 'l-1', slot: 1 }
  const shut = { link: 'l-2', slot: 2 }

  it('its own id, the number of its place, and which places are taken by what is not shown', () => {
    const rows = [linked('p-1', 'P1', ALL, seen), linked('p-2', 'P2', [false], shut)]
    expect(cellOf(of('sub'), 'places', rows)).toEqual({
      items: [{ ...seen, id: 'p-1', key: 'P1' }],
      ...{ hasHidden: true, hiddenSlots: [2] },
    })
    // of a link without places none are told, whatever the row says
    expect(cellOf(of('sub'), 'crew', rows)).toEqual({
      items: [{ ...seen, id: 'p-1', key: 'P1' }],
      hasHidden: true,
    })
  })

  it('that its record was deleted, to nobody but those who see all of them', () => {
    const rows = [linked('p-2', 'P2', [false], { deleted: true })]
    expect(cellOf(of('sub'), 'crew', rows)).toEqual({ items: [], hasHidden: true })
    expect(cellOf(of('boss'), 'crew', rows)).toEqual({
      ...{ items: [], hasHidden: false, hasDeleted: true },
    })
    expect(cellOf(of('lab'), 'crew', rows)).toEqual({ items: [], hasHidden: true })
    // one that is there and not seen beside it is still said to be there
    const both = [...rows, { id: 'p-3', key: 'P3', marks: null }]
    expect(cellOf(of('boss'), 'crew', both)).toEqual({
      ...{ items: [], hasHidden: true, hasDeleted: true },
    })
  })

  it('nothing while nobody works it out', () => {
    const row = { ...JOB, values: { last_doc: null } }
    expect(project(as('boss'), row, ALL, 'person')?.values).toEqual({ last_doc: null })
  })
})

describe('fields that cannot be split (whole)', () => {
  const SHEET: RecordRow = {
    id: 's-1',
    version: 1,
    key: 'S-1',
    values: { sheet_no: 'S-1', scan: 'file-1' },
  }
  // the ways of sub on sheet: 0 owner, 1 via its jobs with whole
  const at = (...ways: { way: number; whole: boolean }[]): ProjectedRecord | null =>
    project(as('sub'), SHEET, [ways], 'sheet')

  it('closes the field on a row opened only by a path whose condition fails, and says so', () => {
    expect(at({ way: 1, whole: false })).toEqual({
      id: 's-1',
      version: 1,
      key: 'S-1',
      values: { sheet_no: 'S-1' },
      closed: ['scan'],
    })
  })

  it('leaves it open when the condition holds or another way opens the row', () => {
    for (const ways of [
      [{ way: 1, whole: true }],
      [{ way: 0, whole: false }],
      [
        { way: 0, whole: true },
        { way: 1, whole: false },
      ],
      [
        { way: 1, whole: false },
        { way: 0, whole: true },
      ],
    ])
      expect(at(...ways), JSON.stringify(ways)).toMatchObject({
        values: { scan: 'file-1' },
        closed: [],
      })
  })

  it('decides anew for every row of a list', () => {
    const access = as('sub')
    const grant = access.record('sheet', 'read')
    if (grant === null) throw new Error('no grant')
    const projectRow = createProjector(access, grant)
    const shown = [true, false, true].map((whole) => {
      const out = projectRow(SHEET, rowMarks(grant, [[{ way: 1, whole }]], SHEET.id))
      return ['scan' in (out?.values ?? {}), out?.closed]
    })
    expect(shown).toEqual([
      [true, []],
      [false, ['scan']],
      [true, []],
    ])
  })

  it('closes it on a row marked without saying which way opened it', () => {
    expect(project(as('sub'), SHEET, [true], 'sheet')).toMatchObject({
      values: { sheet_no: 'S-1' },
      closed: ['scan'],
    })
    // where no way of the permit has a condition, the short mark is enough
    expect(project(as('maker'), JOB, [true])).toMatchObject({ closed: [] })
    expect(project(as('boss'), SHEET, [true], 'sheet')).toMatchObject({
      values: { scan: 'file-1' },
      closed: [],
    })
  })

  it('needs one good path of several, also when each closes other fields', () => {
    const via = ['record_types', 'sheet', 'party_access', 'via']
    const whole = { link: ['jobs'], party: 'owner' }
    const second = {
      link: ['jobs'],
      party: 'owner',
      scopes: ['own'],
      whole: { ...whole, fields: ['kind', 'scan'] },
    }
    const compiled = compileAccess(change(DEFINITION, { at: via, append: second }))
    const access = effectiveAccess(compiled, person(['sub']))
    const row = { ...SHEET, values: { ...SHEET.values, kind: 'k1' } }
    const shown = (first: boolean, other: boolean): string[] => {
      const marks = [
        [
          { way: 1, whole: first },
          { way: 2, whole: other },
        ],
      ]
      const out = project(access, row, marks, 'sheet')
      return [
        ...Object.keys(out?.values ?? {}).sort(),
        ...(out?.closed ?? []).map((c) => `not ${c}`),
      ]
    }
    // kind is closed only by the second path, and the first one opens the row without closing it
    expect(shown(false, false)).toEqual(['kind', 'sheet_no', 'not scan'])
    expect(shown(true, false)).toEqual(['kind', 'scan', 'sheet_no'])
    expect(shown(false, true)).toEqual(['kind', 'scan', 'sheet_no'])
  })

  it('does not name a closed field the role never sees, nor one another role shows', () => {
    const hide = { at: ['roles', 'sub', 'hidden_fields', 'sheet'], set: ['scan'] }
    const access = effectiveAccess(compileAccess(change(DEFINITION, hide)), person(['sub']))
    const failed: Marks = [[{ way: 1, whole: false }]]
    expect(project(access, SHEET, failed, 'sheet')).toMatchObject({ closed: [] })
    const both = project(as('sub', 'viewer'), SHEET, failed, 'sheet')
    expect(both).toMatchObject({ values: { scan: 'file-1' }, closed: [] })
  })

  it('closes what is worked out from the closed field and the parts of a closed one', () => {
    const d = change(
      DEFINITION,
      {
        at: ['record_types', 'sheet', 'fields', 'scan_note'],
        set: { type: 'text', visible_when: { field: 'scan', is_not: null } },
      },
      {
        at: ['record_types', 'sheet', 'party_access', 'via', 0, 'whole', 'fields'],
        set: ['scan', 'jobs'],
      },
    )
    const access = effectiveAccess(compileAccess(d), person(['sub']))
    const values = { sheet_no: 'S-1', scan: 'f', scan_note: 'n', jobs: [] }
    const out = project(access, { ...SHEET, values }, [[{ way: 1, whole: false }]], 'sheet')
    expect(out?.values).toEqual({ sheet_no: 'S-1' })
    expect(out?.closed).toEqual(['jobs', 'jobs.outcome', 'scan', 'scan_note'])
  })
})

describe('rowViews', () => {
  it('answers per path for history lines and cells', () => {
    const grant = as('sub').record('job', 'read')
    if (grant === null) throw new Error('no grant')
    const view = rowViews(grant)(rowMarks(grant, ALL, JOB.id))
    expect(['note', 'checks.result', 'crew.remark'].map((p) => view?.shows(p))).toEqual([
      true,
      true,
      true,
    ])
    expect(['cost', 'crew.hours', 'ghost', 'constructor'].map((p) => view?.shows(p))).toEqual([
      false,
      false,
      false,
      false,
    ])
    expect(rowViews(grant)(rowMarks(grant, [false], JOB.id))).toBeNull()
  })
})

describe('speed', () => {
  it('projects 10,000 wide rows well inside the time of a list', () => {
    const access = as('sub')
    const grant = access.record('job', 'read')
    if (grant === null) throw new Error('no grant')
    const job = bound(access, JOB)
    const rows = Array.from({ length: 10_000 }, (_, i) => ({ ...job, id: `job-${String(i)}` }))
    const projectRow = createProjector(access, grant)
    const start = performance.now()
    const out = rows.map((row) => projectRow(row, rowMarks(grant, ALL, row.id)))
    const ms = performance.now() - start
    expect(out).toHaveLength(rows.length)
    // The widest real record (119 cells) takes about 0.35 s for 10,000 rows, 4 ms for a page of 100. The wide limit
    // keeps a busy machine from failing the test.
    expect(ms).toBeLessThan(2_000)
  })
})

describe('a value nobody can tell the source of', () => {
  it('is not given: it may be the id of a person', () => {
    const at = (name: string): string[] => ['record_types', 'job', 'fields', name]
    const formula = { op: 'concat', args: ['note', 'gone_field'] }
    const d = change(
      DEFINITION,
      { at: at('lost'), set: { type: 'computed', formula } },
      { at: at('kept'), set: { type: 'computed', formula: { op: 'concat', args: ['note'] } } },
    )
    const access = effectiveAccess(compileAccess(d), person(['boss']))
    const row = { ...JOB, values: { note: 'n', lost: 'user-1', kept: 'n' } }
    const grant = access.record('job', 'read')
    if (grant === null) throw new Error('the boss reads jobs')
    const shown = createProjector(access, grant)(row, readMarks(access, 'job', ALL, row.id))
    expect(shown?.values).toEqual({ note: 'n', kept: 'n' })
  })
})
