// The second import of a file (decision 0034 §6, 228): what a table tells of `then`, by hand for the ready roles, and that
// nothing of it is told to whoever does not see what it stands on.
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import {
  cardOf,
  compileAccess,
  compileRecords,
  effectiveAccess,
  viewDefinition,
} from '../src/index.ts'
import type { ViewDefinition } from '../src/index.ts'
import { JOINT_VIEW, jointsOf, RECORDS, withJoints } from './entry-fixture.ts'
import { change, person, readRealDefinition, role } from './support.ts'
import { named } from './view-fixture.ts'

type Then = NonNullable<ViewDefinition['imports']>['entries'][number]['then']

const field = (name: string, type: string, more: object = {}): object => ({
  [name]: { type, label: named(name), ...more },
})
const SLIP = {
  ...{ label: named('slip'), module: 'jobs', key: ['slip_no'] },
  fields: {
    ...field('slip_no', 'text', { required: true }),
    ...field('of_joint', 'link', { to: 'joint', required: true }),
    ...field('grade', 'choice', { options: 'grades' }),
    ...field('ends_on', 'date'),
  },
}
const HEADINGS = { 'SLIP NO': 'slip_no', GRADE: 'grade', 'ENDS ON': 'ends_on' }
const file = (
  id: string,
  type: string,
  match: string[],
  columns: object,
  more = {},
): FixtureOp => ({
  at: ['imports', id],
  set: {
    ...{ label: named(id), module: 'jobs', record_type: type, mode: 'upsert' },
    match,
    columns,
    ...more,
  },
})
const loader = (slip: readonly string[], more: object = {}): FixtureOp => ({
  at: ['roles', 'loader'],
  set: role({
    records: { ...RECORDS, joint: ['read', 'import', 'create', 'update'], slip },
    ...more,
  }),
})
const ALL = ['read', 'import', 'create', 'update']
const SLIPS = file('slips', 'slip', ['slip_no'], HEADINGS)
const table = (...ops: FixtureOp[]): JsonObject =>
  withJoints(
    { imports: ['joints_file'] },
    {
      at: ['option_lists', 'grades'],
      set: {
        module: 'jobs',
        label: named('grades'),
        items: [{ id: 'fine', label: named('fine') }],
      },
    },
    { at: ['record_types', 'slip'], set: SLIP },
    file(
      ...(['joints_file', 'joint'] as const),
      ['plan', 'piece', 'joint_no'],
      { PLAN: 'plan', PIECE: 'piece', NO: 'joint_no', FIRM: 'firm' },
      { open: [], then: { import: 'slips', link: 'of_joint' } },
    ),
    SLIPS,
    loader(ALL),
    ...ops,
  )
const viewOf = (definition: JsonObject, ...roles: string[]): ViewDefinition =>
  jointsOf(definition, roles.length === 0 ? ['loader'] : roles)
const thenOf = (definition: JsonObject, ...roles: string[]): Then =>
  viewOf(definition, ...roles).imports?.entries[0]?.then
const NO_THEN: FixtureOp = { at: ['imports', 'joints_file', 'then'], remove: true }
const CLOSED = { label: named('slip'), isClosed: true }

describe('the import that reads the rows again', () => {
  it('is told with its link, its columns and their options', () => {
    const view = viewOf(table())
    const then = view.imports?.entries[0]?.then
    expect(then).toMatchObject({
      ...{ label: named('slip'), type: 'slip', rights: { canCreate: true, canUpdate: true } },
      entry: {
        ...{ id: 'slips', label: named('slips'), mode: 'upsert', match: ['slip_no'] },
        ...{ columns: HEADINGS, submits: false, isNumbered: false },
      },
      link: { path: 'of_joint', type: 'link', write: { field: 'of_joint', link: true } },
      columns: [
        { path: 'slip_no', key: true, keyPlace: 0, write: { field: 'slip_no', required: true } },
        { path: 'grade', list: 'grades', write: { field: 'grade' } },
        { path: 'ends_on', type: 'date', write: { field: 'ends_on' } },
      ],
    })
    expect(view.lists['grades']).toEqual([{ id: 'fine', label: named('fine'), active: true }])
  })

  it('leaves the rest of the answer as it was', () => {
    const { lists, imports, ...rest } = viewOf(table())
    const { lists: before, imports: alone, ...same } = viewOf(table(NO_THEN))
    expect(rest).toEqual(same)
    expect(Object.keys(lists)).toEqual([...Object.keys(before), 'grades'])
    expect(imports?.others).toEqual(alone?.others)
    expect(alone?.entries[0]).not.toHaveProperty('then')
  })

  it('is not told in a definition whose second import cannot be used', () => {
    expect(thenOf(table(file('slips', 'plan', ['plan_no'], { NO: 'plan_no' })))).toBeUndefined()
    expect(thenOf(table({ at: ['imports', 'slips'], remove: true }))).toBeUndefined()
    const gone = { at: ['record_types', 'slip', 'fields', 'of_joint'], remove: true } as const
    expect(thenOf(table(gone))).toBeUndefined()
    const astray = { at: ['record_types', 'slip', 'fields', 'of_joint', 'to'], set: 'plan' }
    expect(thenOf(table(astray))).toBeUndefined()
  })

  it('adds records whose number the program gives', () => {
    const at = ['record_types', 'slip', 'fields', 'slip_no']
    const set = { type: 'sequence', label: named('slip_no'), pattern: 'S-{000}' }
    expect(thenOf(table({ at, set }))).toMatchObject({
      ...{ entry: { isNumbered: true }, rights: { canCreate: true, canUpdate: true } },
    })
  })

  it('has no frozen column where the table freezes one of the same name', () => {
    const listed = [...JOINT_VIEW.columns, 'grade']
    const frozen = viewOf(
      table(
        { at: ['views', 'joints', 'columns'], set: listed },
        { at: ['views', 'joints', 'frozen'], set: ['grade'] },
      ),
    )
    expect(frozen.columns.find(({ path }) => path === 'grade')?.frozen).toBe(true)
    expect(frozen.imports?.entries[0]?.then).toEqual(thenOf(table()))
  })
})

// decision 0034 §4a: the two filters of a mark and the strip of what an upload left stand on this
describe('a text that does not fit, on a record the second import writes', () => {
  const textsOf = (definition: JsonObject, type = 'slip'): boolean | undefined => {
    const access = effectiveAccess(compileAccess(definition), person(['loader']))
    const card = cardOf(access, type, { models: compileRecords(definition) })
    if (card === null) throw new Error('the person has no such card')
    return card.texts
  }

  it('may be marked, and not where no import writes the type', () => {
    expect(textsOf(table())).toBe(true)
    expect(textsOf(table(NO_THEN))).toBeUndefined()
    // a type with fields of the same names is another type
    const at = ['record_types', 'plan', 'fields']
    const slip_no = { at: [...at, 'slip_no'], set: { type: 'text', label: named('slip_no') } }
    const of_joint = { at: [...at, 'of_joint'], set: { type: 'text', label: named('of_joint') } }
    expect(textsOf(table(slip_no, of_joint), 'plan')).toBeUndefined()
  })

  it('may be marked for whoever only reads the records, whatever they see of the first type', () => {
    expect(textsOf(table(loader(['read'])))).toBe(true)
    expect(textsOf(table(loader(['read'], { hidden_fields: { joint: ['firm'] } })))).toBe(true)
  })

  it.each(['of_joint', 'slip_no'])('is as if %s was never there where that is closed', (path) => {
    const closed = table(loader(ALL, { hidden_fields: { slip: [path] } }))
    expect(textsOf(closed)).toBeUndefined()
    const never = { at: ['record_types', 'slip', 'fields', path], remove: true } as const
    const key = { at: ['record_types', 'slip', 'key'], remove: true } as const
    expect(textsOf(table(never, ...(path === 'slip_no' ? [key] : [])))).toBeUndefined()
  })
})

describe('to whoever may not use it', () => {
  it.each<[string, readonly string[], object]>([
    ['does not upload the second type', ['read', 'create', 'update'], {}],
    ['uploads it and writes none', ['read', 'import'], {}],
    ['does not write the link', ALL, { readonly_fields: { slip: ['of_joint'] } }],
    // what the file says of it would be compared with nothing, and the wrong one be linked (227)
    ['does not say whose a first record is', ALL, { readonly_fields: { joint: ['firm'] } }],
  ])('only that it is closed is told: %s', (_name, slip, more) => {
    const view = viewOf(table(loader(slip, more)))
    expect(view.imports?.entries[0]?.then).toEqual(CLOSED)
    expect(JSON.stringify(view)).not.toMatch(/slip_no|of_joint|ends_on|grades/)
  })

  it('a number that is not written lets nothing be added, and what is there is changed', () => {
    const shut = { readonly_fields: { slip: ['slip_no'] } }
    expect(thenOf(table(loader(ALL, shut)))).toMatchObject({
      rights: { canCreate: false, canUpdate: true },
    })
  })

  it('the import of one role and the writing of another make no right', () => {
    const other = { at: ['roles', 'other'], set: role({ records: { slip: ['read', 'import'] } }) }
    const both = table(loader(['read', 'create', 'update']), other)
    expect(thenOf(both, 'loader', 'other')).toEqual(CLOSED)
  })

  it.each<[string, readonly string[], object]>([
    ['the type', [], {}],
    ['the link', ALL, { hidden_fields: { slip: ['of_joint'] } }],
    ['the number', ALL, { hidden_fields: { slip: ['slip_no'] } }],
    ['whose the first record is', ALL, { hidden_fields: { joint: ['firm'] } }],
  ])('nothing at all is told where this is not seen: %s', (_name, slip, more) => {
    const view = viewOf(table(loader(slip, more)))
    expect(view.imports?.entries).toHaveLength(1)
    expect(view).toEqual(viewOf(table(loader(slip, more), NO_THEN)))
  })

  it('nothing of it is told, nor its options, where the first import is not told', () => {
    const first = file('joints_file', 'joint', ['joint_no', 'size'], { NO: 'joint_no' })
    const then = { import: 'slips', link: 'of_joint' }
    const both = (...ops: FixtureOp[]): ViewDefinition =>
      viewOf(
        table(
          first,
          { at: ['imports', 'joints_file', 'then'], set: then },
          file('plain', 'joint', ['joint_no'], { NO: 'joint_no' }),
          { at: ['views', 'joints', 'imports'], set: ['joints_file', 'plain'] },
          ...ops,
        ),
      )
    expect(both().lists).toHaveProperty('grades')
    const closed = loader(ALL, { hidden_fields: { joint: ['size'] } })
    expect(both(closed).imports?.entries.map(({ id }) => id)).toEqual(['plain'])
    expect(JSON.stringify(both(closed))).toBe(JSON.stringify(both(closed, NO_THEN)))
  })

  it('a column that is closed is as one that was never written', () => {
    const closed = JSON.stringify(
      viewOf(table(loader(ALL, { hidden_fields: { slip: ['grade'] } }))),
    )
    const open = { 'SLIP NO': 'slip_no', 'ENDS ON': 'ends_on' }
    expect(closed).toBe(
      JSON.stringify(viewOf(table(loader(ALL), file('slips', 'slip', ['slip_no'], open)))),
    )
    expect(closed).not.toContain('fine')
  })

  it('a first type that belongs to nobody asks for no owner', () => {
    const free = { at: ['record_types', 'joint', 'party_field'], remove: true } as const
    const access = { at: ['record_types', 'joint', 'party_access'], remove: true } as const
    expect(
      thenOf(table(free, access, loader(ALL, { hidden_fields: { joint: ['firm'] } }))),
    ).toMatchObject({ type: 'slip' })
    expect(
      thenOf(table(free, access, loader(ALL, { readonly_fields: { joint: ['firm'] } }))),
    ).toMatchObject({ type: 'slip' })
  })
})

describe('the ready packages', () => {
  const definition = readRealDefinition()
  const models = compileRecords(definition)
  const compiled = compileAccess(definition)
  const viewFor = (view: string, role: string, from = compiled): ViewDefinition | undefined =>
    viewDefinition(effectiveAccess(from, person([role])), view, { models })?.view
  const WELDERS = 'welder_grid'
  const LABEL = { tr: 'Qualification (certificate)', en: 'Qualification (certificate)' }

  it.each(['project_manager', 'welding_engineer'])(
    'a list of welders brings their certificates, to %s',
    (role) => {
      const [first, second] = viewFor(WELDERS, role)?.imports?.entries ?? []
      expect(first?.then).toMatchObject({
        ...{ label: LABEL, type: 'qualification', rights: { canCreate: true, canUpdate: true } },
        ...{ entry: { id: 'qualification_import' }, link: { path: 'welder' } },
      })
      const then = first?.then
      if (then === undefined || 'isClosed' in then) throw new Error('it is closed')
      expect(then.columns.map(({ path }) => path)).toEqual([
        ...['cert_no', 'expiry_date', 'cert_date', 'processes', 'standard', 'material_groups'],
        ...['positions', 'thickness_min_mm', 'thickness_max_mm', 'dia_min_inch', 'dia_max_inch'],
      ])
      // what the certificate cannot be without beside its welder
      const needed = then.columns.filter(({ write }) => write?.required)
      expect(needed.map(({ path }) => path)).toEqual(['cert_no', 'expiry_date'])
      expect(second?.id).toBe('welder_status_update')
      expect(second).not.toHaveProperty('then')
    },
  )

  it.each([
    ...['construction_engineer', 'qc_engineer', 'qc_inspector', 'subcon_quality', 'client_qc'],
    ...['client_commissioning', 'third_party', 'read_only', 'ndt_contractor'],
  ])('and %s uploads neither', (role) => {
    expect(viewFor(WELDERS, role)?.imports ?? null).toBeNull()
  })

  it('a role that sees the company of a welder and does not write it uploads no certificate', () => {
    const at = ['roles', 'welding_engineer', 'readonly_fields', 'welder']
    const from = compileAccess(change(definition, { at, set: ['company'] }))
    expect(viewFor(WELDERS, 'welding_engineer', from)?.imports?.entries[0]?.then).toEqual({
      ...{ label: LABEL, isClosed: true },
    })
  })

  it.each<[string, readonly string[], object | undefined]>([
    [
      'reads the certificates and does not upload them',
      ['read', 'create', 'update'],
      { label: LABEL, isClosed: true },
    ],
    ['does not see them', [], undefined],
  ])('a role of the project that %s', (_name, qualification, then) => {
    const at = ['roles', 'welding_engineer', 'records', 'qualification']
    const from = compileAccess(change(definition, { at, set: qualification }))
    expect(viewFor(WELDERS, 'welding_engineer', from)?.imports?.entries[0]?.then).toEqual(then)
  })

  it('the table of the certificates marks the texts an upload left, for whoever reads it', () => {
    for (const role of ['project_manager', 'welding_engineer', 'qc_engineer', 'read_only'])
      expect(viewFor('qualification_grid', role)?.texts, role).toBe(true)
  })

  it('no other table has a second import, and the certificates have no button of their own', () => {
    for (const view of compiled.tables.keys())
      for (const entry of viewFor(view, 'project_manager')?.imports?.entries ?? [])
        if (entry.id !== 'welder_import') expect(entry, view).not.toHaveProperty('then')
    expect(viewFor('qualification_grid', 'project_manager')?.imports).toBeNull()
  })
})
