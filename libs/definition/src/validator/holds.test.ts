// Which fields hold a person or a party (decision 0019 §7): by their type, kept by a rollup or worked out by a formula.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { composeFixture, edited } from '../testing/access-fixtures.ts'
import type { PackageFiles } from '../testing/access-fixtures.ts'
import type { JsonObject } from '../json/value.ts'
import { accessModel } from './access-model.ts'
import type { AccessField, AccessModel } from './access-model.ts'

const FILE = join(
  ...[dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..'],
  ...['tools', 'fixtures', 'access_packages.json'],
)
const { packages } = JSON.parse(readFileSync(FILE, 'utf8')) as { packages: PackageFiles }

const rollup = (more: object): object => ({ type: 'rollup', ...more })
const computed = (formula: unknown): object => ({ type: 'computed', formula })
const CREW = { from: 'job.crew', aggregate: 'latest' }

/** The made-up definition with these fields added: 'job.x', 'person.x', 'checks.x' in the group. */
function withFields(fields: Readonly<Record<string, object>>): AccessModel {
  const ops = Object.entries(fields).map(([path, set]) => {
    const [type = '', name = ''] = path.split('.')
    const within =
      type === 'checks' ? ['job', 'field_groups', 'checks', 'fields'] : [type, 'fields']
    return { at: ['record_types', ...within, name], set }
  })
  return accessModel(edited(composeFixture(packages, ['base', 'extra']), ops) as JsonObject)
}
function holds(model: AccessModel, path: string): AccessField['holds'] {
  const [type = '', name = ''] = path.split('.')
  const job = model.recordTypes.get('job')?.fields
  const field =
    type === 'checks'
      ? job?.get(type)?.inner.get(name)
      : model.recordTypes.get(type)?.fields.get(name)
  if (field === undefined) throw new Error(path)
  return field.holds
}
const holdsOf = (
  path: string,
  field: object,
  more: Readonly<Record<string, object>> = {},
): unknown => holds(withFields({ 'job.boss': { type: 'user' }, ...more, [path]: field }), path)

describe('a field that holds a person or a party', () => {
  it('by its type, also when the engine writes it', () => {
    const model = withFields({ 'job.boss': { type: 'user' }, 'checks.boss': { type: 'user' } })
    const at = ['job.boss', 'checks.boss', 'job.created_by', 'job.open_approved_by', 'job.owner']
    expect(at.map((path) => holds(model, path))).toEqual([
      ...['person', 'person', 'person', 'person', 'party'],
    ])
    const none = ['job.note', 'job.crew', 'job.checks', 'job.job_state', 'job.created_at']
    expect(none.map((path) => holds(model, path))).toEqual(none.map(() => undefined))
  })

  it('beside a link and in a column', () => {
    const crew = { type: 'link', to: 'person', many: true, through: { by: { type: 'user' } } }
    const table = { type: 'table', columns: { of: { type: 'party' } } }
    const fields = withFields({ 'job.crew': crew, 'job.readings': table }).recordTypes.get(
      'job',
    )?.fields
    expect(fields?.get('crew')?.inner.get('by')?.holds).toBe('person')
    expect(fields?.get('readings')?.inner.get('of')?.holds).toBe('party')
  })

  it.each([
    ['the last one of the linked records', rollup({ ...CREW, field: 'owner' }), 'party'],
    ['the first one', rollup({ ...CREW, aggregate: 'min', field: 'boss' }), 'person'],
    ['one read through another link', rollup({ ...CREW, field: 'origin.boss' }), 'person'],
    ['one that is worked out there', rollup({ ...CREW, field: 'last' }), 'person'],
    [
      'how many different ones',
      rollup({ ...CREW, aggregate: 'count_distinct', field: 'boss' }),
      undefined,
    ],
    ['something else of them', rollup({ ...CREW, field: 'note' }), undefined],
  ])('kept by a rollup: %s', (_name, field, expected) => {
    expect(holdsOf('person.kept', field, { 'job.last': computed('boss') })).toBe(expected)
  })

  it('kept from beside the link', () => {
    const crew = { type: 'link', to: 'person', many: true, through: { by: { type: 'user' } } }
    const field = rollup({ ...CREW, field: 'link.by' })
    expect(holdsOf('person.kept', field, { 'job.crew': crew })).toBe('person')
    const own = rollup({ from: 'crew', aggregate: 'latest', field: 'link.by' })
    expect(holdsOf('job.kept', own, { 'job.crew': crew })).toBe('person')
  })

  it.each([
    ['a field as it is', 'boss', 'person'],
    ['of a linked record', 'origin.owner', 'party'],
    [
      'put into a text',
      { op: 'concat', args: ['note', { op: 'concat', args: ['boss'] }] },
      'person',
    ],
    [
      'the result of a case',
      { cases: [{ otherwise: true, value: { op: 'max', args: ['boss'] } }] },
      'person',
    ],
    [
      'only what decides the case',
      { cases: [{ when: { field: 'boss', is: null }, value: 1 }] },
      undefined,
    ],
    [
      'a bare word in a case, which is an option',
      { cases: [{ otherwise: true, value: 'boss' }] },
      undefined,
    ],
    ['a number', { op: 'mul', args: ['cost', 2] }, undefined],
    ['nothing there is', 'nope', 'unresolved'],
  ])('worked out by a formula: %s', (_name, formula, expected) => {
    expect(holdsOf('job.made', computed(formula))).toBe(expected)
  })

  it('a circle ends, and what is beside it still counts', () => {
    const more = {
      'job.a': computed({ op: 'concat', args: ['b', 'boss'] }),
      'job.b': computed('a'),
    }
    expect(holdsOf('job.a', more['job.a'], more)).toBe('person')
    expect(holdsOf('job.c', computed('c'))).toBeUndefined()
  })
})

it('the type of a value is that of the field a rollup keeps', () => {
  const model = withFields({ 'person.kept': rollup({ ...CREW, field: 'owner' }) })
  const type = (path: string): unknown => {
    const [rt = '', name = ''] = path.split('.')
    return model.recordTypes.get(rt)?.fields.get(name)?.type
  }
  expect(['person.kept', 'job.job_state', 'job.checks', 'job.done'].map(type)).toEqual([
    ...['party', '_state', undefined, 'boolean'],
  ])
})

describe('what cannot be followed', () => {
  const at = (path: string, field: object, ops: readonly object[] = []): unknown => {
    const [type = '', name = ''] = path.split('.')
    const all = [
      { at: ['record_types', 'job', 'fields', 'boss'], set: { type: 'user' } },
      { at: ['record_types', type, 'fields', name], set: field },
      ...ops,
    ]
    const d = edited(composeFixture(packages, ['base', 'extra']), all as never)
    return holds(accessModel(d as JsonObject), path)
  }
  const PARENT = [{ at: ['record_types', 'job', 'parent'], set: 'person' }]
  const children = (more: object): object =>
    rollup({ from: 'children', aggregate: 'latest', ...more })

  it('is said, not taken for a value like any other', () => {
    expect(at('person.kept', rollup({ ...CREW, field: 'ghost' }))).toBe('unresolved')
    expect(at('person.kept', rollup({ from: 'ghost.crew', aggregate: 'max', field: 'boss' }))).toBe(
      'unresolved',
    )
    expect(at('job.made', computed({ op: 'concat', args: ['note', 'ghost'] }))).toBe('unresolved')
    expect(at('job.made', computed({ first_of: ['boss'] }))).toBe('unresolved')
    expect(at('job.made', computed({ op: 'concat', args: ['ghost', 'boss'] }))).toBe('person')
    expect(at('job.made', computed({ cases: [{ otherwise: true, value: { lookup: 'x' } }] }))).toBe(
      'unresolved',
    )
  })

  it('is not said of what holds nobody', () => {
    for (const formula of [
      5,
      'today',
      'settings.x',
      { metric: 'm' },
      { op: 'mul', args: ['cost', 2] },
    ])
      expect(at('job.made', computed(formula)), JSON.stringify(formula)).toBeUndefined()
    expect(
      at('person.kept', rollup({ ...CREW, aggregate: 'max', measure: 'cost' })),
    ).toBeUndefined()
    expect(at('person.kept', rollup({ metric: 'm', by: 'job.crew' }))).toBeUndefined()
  })

  it('the records below a record are followed too', () => {
    expect(at('person.kept', children({ field: 'boss' }), PARENT)).toBe('person')
    expect(at('person.kept', children({ field: 'owner', aggregate: 'max' }), PARENT)).toBe('party')
    expect(at('person.kept', children({ field: 'note' }), PARENT)).toBeUndefined()
    expect(at('person.kept', children({ aggregate: 'count' }), PARENT)).toBeUndefined()
    const read = [
      ...PARENT,
      {
        at: ['record_types', 'person', 'fields', 'text'],
        set: computed({ op: 'concat', args: ['kept'] }),
      },
    ]
    expect(at('person.kept', children({ field: 'boss' }), read)).toBe('person')
    expect(at('person.kept', children({ field: 'boss' }))).toBe('unresolved')
  })
})
