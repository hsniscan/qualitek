// What the eleven ready roles get of a column that is added to a table (decision 0031 §4, K5). Written by hand from the
// decision: whoever is of the main contractor and sees every record sees it, and writes it where the record can be
// changed; nobody else is told of it.
import { applyPatch } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import { get, jsonEqual } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import {
  accessDiff,
  columnPlaces,
  compileAccess,
  compileRecords,
  effectiveAccess,
  isOutdated,
  viewDefinition,
} from '../../src/index.ts'
import type { AccessPerson, ColumnPlan, Right } from '../../src/index.ts'
import { change, person, readRealDefinition } from '../support.ts'
import { added, expectOnlyTheField, FIELD, OWNER } from './support.ts'

const definition = readRealDefinition()

type Gets = 'writes' | 'adds' | 'sees' | 'nothing'
/** `adds`: only in a new record. */
const TABLES: Readonly<Record<string, Readonly<Record<string, Gets>>>> = {
  weld_log_grid: {
    project_manager: 'writes',
    qc_engineer: 'writes',
    qc_inspector: 'writes',
    welding_engineer: 'writes',
    construction_engineer: 'writes',
    subcon_quality: 'nothing',
    client_qc: 'nothing',
    third_party: 'nothing',
    read_only: 'nothing',
    ndt_contractor: 'nothing',
    client_commissioning: 'nothing',
  },
  // a table of rules, which not all of the house may change
  ndt_rules_grid: {
    project_manager: 'writes',
    qc_engineer: 'writes',
    qc_inspector: 'sees',
    welding_engineer: 'sees',
    construction_engineer: 'sees',
    subcon_quality: 'nothing',
    client_qc: 'nothing',
    third_party: 'nothing',
    read_only: 'nothing',
    ndt_contractor: 'nothing',
    client_commissioning: 'nothing',
  },
}
const PLACES: Readonly<Record<string, string>> = {
  weld_log_grid: 'weld_date',
  ndt_rules_grid: 'group:rates',
}

it('the ready packages can be changed', () => {
  expect(isOutdated(definition)).toBe(false)
})

describe.each(Object.keys(TABLES))('a column in %s', (view) => {
  const expected = TABLES[view] ?? {}
  const after = PLACES[view] ?? ''
  const make = (): ColumnPlan =>
    added(definition, { view, type: 'date', label: 'Paint date', after })
  const plan = make()
  const [of, models] = [compileAccess(plan.definition), compileRecords(plan.definition)]

  it('is written down for every role', () => {
    expect(Object.keys(expected).sort()).toEqual(Object.keys(definition['roles'] as object).sort())
  })

  it.each(Object.entries(expected))('%s: %s', (role, gets) => {
    const access = effectiveAccess(of, person([role]))
    const shown = viewDefinition(access, view, { models })?.view
    const column = shown?.columns.find(({ path }) => path === FIELD)
    const got =
      column === undefined
        ? 'nothing'
        : column.write === undefined
          ? 'sees'
          : column.write.only === 'create'
            ? 'adds'
            : 'writes'
    expect(got).toBe(gets)
    if (got === 'nothing') {
      expect(JSON.stringify(shown ?? null)).not.toMatch(/Paint|field_/u)
      return
    }
    expect(column).toMatchObject({ name: { tr: 'Paint date', en: 'Paint date' }, type: 'date' })
    expect(column).toMatchObject({ sort: true, filter: true })
    expect(shown?.filters).toContain(FIELD)
  })

  it('is what the page before it is saved says', () => {
    const { sees, writes, hidden, isRuleTable } = plan.effect
    const rolesOf = (...gets: Gets[]): string[] =>
      Object.entries(expected).flatMap(([role, one]) => (gets.includes(one) ? [role] : []))
    const ids = (all: readonly { readonly role: string }[]): string[] => all.map(({ role }) => role)
    expect(ids(sees).sort()).toEqual(rolesOf('writes', 'adds', 'sees').sort())
    expect(ids(writes).sort()).toEqual(rolesOf('writes', 'adds').sort())
    // of the others only those that read the records
    for (const role of ids(hidden)) expect(expected[role]).toBe('nothing')
    expect(isRuleTable).toBe(view === 'ndt_rules_grid')
  })

  it('is hidden by name from everybody else, also from those that name what they see', () => {
    const roles = plan.definition['roles'] as Record<string, { hidden_fields?: object } | undefined>
    const listed = Object.keys(expected).filter((role) =>
      JSON.stringify(roles[role]?.hidden_fields ?? {}).includes(FIELD),
    )
    expect(listed).toEqual(Object.keys(expected).filter((role) => expected[role] === 'nothing'))
  })

  it('takes no right from anybody and gives none on another field', () => {
    const isOfTheField = (right: Right): boolean => right.kind === 'field' && right.path === FIELD
    for (const { role, change, gained, lost } of accessDiff(definition, plan.definition)) {
      expect([role, change, lost]).toEqual([role, 'changed', []])
      expect(gained.filter((right) => !isOfTheField(right))).toEqual([])
      expect(expected[role]).not.toBe('nothing')
    }
  })

  it('changes nothing else, and goes without a trace', () => {
    expectOnlyTheField(definition, plan.definition)
    const back = applyPatch(plan.definition, plan.inverse)
    expect(back.ok && jsonEqual(back.definition, definition)).toBe(true)
  })
})

/** By hand, from the decision: of the weld log only the quality of the subcontractor can be let write. */
const OPENS: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  owner: {
    ...{ subcon_quality: ['see', 'write'], client_qc: ['see'], third_party: ['see'] },
    ...{ read_only: ['see'], ndt_contractor: ['see'] },
  },
  project_manager: {
    ...{ subcon_quality: ['see', 'write'], client_qc: ['see'], third_party: ['see'] },
    ...{ read_only: ['see'], ndt_contractor: ['see'] },
  },
  // the manager of another company: none of the rights is one of his own
  adviser: {
    ...{ subcon_quality: [], client_qc: [], third_party: [], read_only: [], ndt_contractor: [] },
    adviser: [],
  },
}

describe('a column of the weld log that is opened to other companies', () => {
  const COLUMN = { view: 'weld_log_grid', type: 'party', label: 'PWHT company' } as const
  const after = 'weld_date'
  const manager = get(definition['roles'], 'project_manager') as JsonObject
  const withAdviser = change(definition, {
    at: ['roles', 'adviser'],
    set: { ...manager, party_kind: 'client', label: { tr: 'Müşavir', en: 'Adviser' } },
  })
  const PEOPLE: Readonly<Record<string, readonly [JsonObject, AccessPerson]>> = {
    owner: [definition, OWNER],
    project_manager: [definition, person(['project_manager'])],
    adviser: [withAdviser, person(['adviser'])],
  }

  it.each(Object.entries(PEOPLE))('%s can open it to those of the list', (who, [from, by]) => {
    const { outside } = added(from, { ...COLUMN, after, by }).effect
    const may = outside.map((one) => [one.role, one.may] as const)
    expect(Object.fromEntries(may)).toEqual(OPENS[who])
  })

  it.each([
    ['nothing', undefined, 'nothing'],
    ['see', 'see', 'sees'],
    ['write', 'write', 'writes'],
  ] as const)('the quality of the subcontractor: %s', (_what, may, gets) => {
    const open = may === undefined ? [] : [{ role: 'subcon_quality', may }]
    const plan = added(definition, { ...COLUMN, after, open, by: person(['project_manager']) })
    const models = compileRecords(plan.definition)
    const of = compileAccess(plan.definition)
    const got = (role: string): Gets => {
      const access = effectiveAccess(of, person([role]))
      const shown = viewDefinition(access, 'weld_log_grid', { models })?.view
      const column = shown?.columns.find(({ path }) => path === FIELD)
      if (column === undefined) return 'nothing'
      return column.write === undefined ? 'sees' : 'writes'
    }
    expect(got('subcon_quality')).toBe(gets)
    for (const role of ['client_qc', 'third_party', 'read_only', 'ndt_contractor'])
      expect(got(role), role).toBe('nothing')
    expectOnlyTheField(definition, plan.definition)
    const subcon = plan.effect.outside.find(({ role }) => role === 'subcon_quality')
    expect(subcon).toMatchObject({ reach: 'own', gets: may ?? 'nothing' })
    const back = applyPatch(plan.definition, plan.inverse)
    expect(back.ok && jsonEqual(back.definition, definition)).toBe(true)
  })
})

describe('every ready table', () => {
  const compiled = compileAccess(definition)
  const tables = [...compiled.tables.values()].filter((one) => one.edit === 'inline')
  const by = person(['project_manager'])

  it.each(tables)('$id: the manager opens it to whoever reads it', ({ id: view, recordType }) => {
    const after = columnPlaces(definition, view, compiled)?.[0]?.after ?? ''
    const asked = { view, type: 'user', label: 'Zz person', after, by } as const
    const { outside } = added(definition, asked).effect
    for (const { role, may } of outside) {
      const records = get(get(definition['roles'], role), 'records')
      const actions = (get(records, recordType) ?? []) as readonly string[]
      const isWriter = actions.includes('create') || actions.includes('update')
      expect(may, role).toEqual(isWriter ? ['see', 'write'] : ['see'])
    }
    // all at once, each with the most it can have
    const open = outside.map(({ role, may }) => ({ role, may: may.at(-1) ?? 'see' }))
    const { effect } = added(definition, { ...asked, open })
    expect(effect.outside.map(({ role, gets }) => ({ role, may: gets }))).toEqual(open)
    expect(effect.hidden).toEqual([])
  })
})
