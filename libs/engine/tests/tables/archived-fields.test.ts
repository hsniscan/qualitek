// A field in the archive is not there for anybody (decision 0031 §9, K30): everything the engine makes of the definition
// is the same as of one that never had the field, while its values are still in the records.
import { validateDefinition } from '@qualitek/definition'
import type { ArchivedField, JsonObject } from '@qualitek/definition'
import { get, keys, str } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import {
  accessDiff,
  columnPlaces,
  compileAccess,
  compileRecords,
  isOutsideRole,
  startingHidden,
} from '../../src/index.ts'
import { change, readRealDefinition, role } from '../support.ts'
import { named } from '../view-fixture.ts'
import {
  compiled,
  everythingToldTo,
  expectOnlyTheField,
  FIELD,
  JOINTS,
  withArchived,
} from './support.ts'
import type { Compiled } from './support.ts'

const VALUES = { [FIELD]: 'SECRET' }

/** Taken out of the view, and seen by every role there is. */
const archivedFrom = (definition: JsonObject, view: string, field: object): ArchivedField =>
  ({
    field: { label: named('Taken away'), ...field },
    places: ['columns', 'filters'].map((list) => ({ at: ['views', view, list], entry: FIELD })),
    roles: Object.fromEntries(
      keys(definition['roles']).map((id) => [id, { sees: true, listed: false, in: [] }]),
    ),
  }) as unknown as ArchivedField

interface Table {
  readonly view: string
  readonly type: string
}

function expectSame(without: Compiled, archived: JsonObject, { view, type }: Table): void {
  expect(validateDefinition(archived)).toEqual([])
  const one = compiled(archived)
  for (const id of keys(without.definition['roles'])) {
    const told = everythingToldTo(without, [id], type, VALUES)
    expect(everythingToldTo(one, [id], type, VALUES), id).toBe(told)
    expect(told).not.toMatch(/SECRET|Taken away/u)
  }
  expect(one.models).toEqual(without.models)
  expect(columnPlaces(archived, view)).toEqual(columnPlaces(without.definition, view))
  expect(startingHidden(archived)).toEqual(startingHidden(without.definition))
  expect(accessDiff(without.definition, archived)).toEqual([])
}

describe('a field in the archive of the made-up table', () => {
  const outside = { party_kind: 'client', records: { joint: ['read', 'update'], plan: ['read'] } }
  const base = change(JOINTS, {
    at: ['roles', 'outside'],
    set: role({ label: named('outside'), ...outside }),
  })
  const table = { view: 'joints', type: 'joint' }

  it.each<[string, object]>([
    ['added in the project', { type: 'text', custom: true }],
    ['with a condition', { type: 'number', visible_when: { field: 'is_spare', is: true } }],
    ['of an option list', { type: 'choice', options: 'zones', default: 'north' }],
    ['worked out', { type: 'computed', formula: { op: 'mul', args: ['size', 3] } }],
  ])('%s', (_name, field) => {
    const archived = withArchived(base, 'joint', FIELD, archivedFrom(base, 'joints', field))
    expectSame(compiled(base), archived, table)
    expectOnlyTheField(base, archived)
  })

  it('is asked nothing by the rules that fill records in, whatever is written in it', () => {
    const real = readRealDefinition()
    const asks = { required: true, visible_when: { field: 'vt_rate', is: 1 } }
    const field = archivedFrom(real, 'weld_log_grid', { type: 'text', default: asks })
    const archived = withArchived(real, 'weld', FIELD, field)
    expect(validateDefinition(archived)).toEqual([])
    expect(compileRecords(archived)).toEqual(compileRecords(real))
  })

  it('among the fields it is told, so the comparison sees what there is to see', () => {
    const { field } = archivedFrom(base, 'joints', { type: 'text' })
    const live = change(base, { at: ['record_types', 'joint', 'fields', FIELD], set: field })
    const told = everythingToldTo(compiled(live), ['writer'], 'joint', VALUES)
    expect(told).toMatch(/SECRET/u)
    expect(compileRecords(live)).not.toEqual(compileRecords(base))
  })
})

describe('a field in the archive of a ready table, for every ready role', () => {
  const real = readRealDefinition()
  const without = compiled(real)
  const tables = [...compileAccess(real).tables.values()].filter(({ edit }) => edit === 'inline')
  const typeOf = (view: string): string => str(get(get(real['views'], view), 'record_type')) ?? ''

  it('some of them are of the house, some are not, and there are 25 tables', () => {
    const outside = keys(real['roles']).filter((id) => isOutsideRole(get(real['roles'], id)))
    expect([outside.length, keys(real['roles']).length, tables.length]).toEqual([6, 11, 25])
  })

  it.each(tables.map(({ id }) => id))('%s', (view) => {
    const type = typeOf(view)
    const field = archivedFrom(real, view, { type: 'text', custom: true })
    expectSame(without, withArchived(real, type, FIELD, field), { view, type })
  })
})
