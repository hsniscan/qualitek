// compileRecords (decision 0019 §0): what it makes of a definition, what it cannot run, and that nobody changes it.
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import { compileRecords, fieldAtPath, writeNumber } from '../../src/index.ts'
import type { CompiledRecords, RecordField } from '../../src/index.ts'
import { change, readRealDefinition } from '../support.ts'
import {
  compiled,
  create,
  f,
  id,
  modelOf,
  RECORDS,
  thing,
  thingWith,
  told,
  valuesOf,
} from './made-up.ts'

const field = (name: string): RecordField | undefined => thing.fields.get(name)
const withField = (set: object, ...at: string[]): CompiledRecords =>
  compileRecords(change(RECORDS, { at: ['record_types', 'thing', ...at], set }))

describe('the fields of a type', () => {
  it('keep what their check needs', () => {
    expect(field('weight')).toMatchObject({ type: 'number', min: 0, max: 100, decimals: 2 })
    expect(field('places')).toMatchObject({ type: 'link', to: 'person', max: 4, slots: true })
    expect(field('friends')).toMatchObject({ many: true, max: 3, slots: false })
    expect(field('by')).toMatchObject({ type: 'user', roles: ['boss'] })
    expect(field('sure')).toMatchObject({ preset: false })
    const limits = field('limits')
    expect(limits?.type === 'table' && [...(limits.rows ?? [])]).toEqual([
      ...[['left', true]],
      ['right', true],
    ])
    expect(field('readings')).toMatchObject({ rows: null })
    const { keyHistory, partyField, ready } = thing
    expect([keyHistory, partyField, ready]).toEqual([true, 'maker', true])
  })

  it('options stand in the order of the list, not in that of the file', () => {
    const colour = field('colour')
    expect(colour?.type === 'choice' && [...colour.options]).toEqual([
      ...[
        ['red', true],
        ['blue', true],
      ],
      ['old', false],
    ])
  })

  it('an item of a group has only the fields made for it', () => {
    const ends = field('ends')
    const names = (item: string): string[] =>
      ends?.type === 'group' ? [...(ends.items.get(item)?.fields.keys() ?? [])].sort() : []
    expect(names('left')).toEqual(['heat', 'only_left', 'shade', 'why'])
    expect(names('right')).toEqual(['heat', 'shade', 'why'])
  })

  it('an automatic number grows past its zeros', () => {
    const seq = field('thing_seq')
    const pattern = seq?.type === 'closed' ? seq.numbered : null
    expect(pattern).toEqual({ prefix: 'T-', digits: 3, suffix: '' })
    const numbers = [1, 999, 1000].map((n) => pattern && writeNumber(pattern, n))
    expect(numbers).toEqual(['T-001', 'T-999', 'T-1000'])
  })

  it('a parent is a link nobody writes yet', () => {
    const at = ['record_types', 'part', 'parent']
    const part = modelOf('part', compileRecords(change(RECORDS, { at, set: 'box' })))
    expect(part.fields.get('parent')).toMatchObject({ type: 'closed', code: 'not_supported' })
  })
})

describe('what this engine cannot run', () => {
  const reasons = ({ problems }: CompiledRecords): string[] =>
    problems.map(({ type, path, reason }) => `${type} ${path}: ${reason}`)

  it.each([
    ['a pattern that cannot be read', { code: f('text', { pattern: '([a-z]' }) }, 'code: pattern'],
    ['a default of another type', { size: f('text', { default: 5 }) }, 'size: default'],
    ['a default that is worked out', { day: f('date', { default: 'today' }) }, 'day: default'],
    [
      'a setting as the default of a text',
      { size: f('text', { default: 'settings.some_limit' }) },
      'size: default',
    ],
    ['today as the default of a text', { size: f('text', { default: 'today' }) }, 'size: default'],
    [
      'a setting among options',
      { colours: f('choice', { options: 'colours', many: true, default: ['settings.x'] }) },
      'colours: default',
    ],
    ['a default person', { by: f('user', { default: id(1) }) }, 'by: default'],
    ['a default party that is one', { maker: f('party', { default: id(1) }) }, 'maker: default'],
    ['a default party', { by: f('user', { default: 'x' }) }, 'by: default'],
    ['a default link', { twin: f('link', { to: 'thing', default: { id: 'x' } }) }, 'twin: default'],
    ['a list nobody has', { colour: f('choice', { options: 'nope' }) }, 'colour: option_list'],
    [
      'a number without its place',
      { thing_seq: f('sequence', { pattern: 'T' }) },
      'thing_seq: number_pattern',
    ],
    [
      'a number with two',
      { thing_seq: f('sequence', { pattern: '{0}{0}' }) },
      'thing_seq: number_pattern',
    ],
    ['a long text in the key', { mark: f('long_text') }, 'mark: key_field'],
    ['a yes or no in the key', { mark: f('boolean') }, 'mark: key_field'],
    [
      'several options in the key',
      { mark: f('choice', { options: 'colours', many: true }) },
      'mark: key_field',
    ],
    ['many links in the key', { box: f('link', { to: 'box', many: true }) }, 'box: key_field'],
    [
      'a worked out value in the key',
      { mark: f('computed', { formula: 'size' }) },
      'mark: key_field',
    ],
  ])('%s: the type is not written, and the reason is told', (_name, fields, reason) => {
    const records = withField(
      Object.values(fields)[0] as object,
      'fields',
      Object.keys(fields)[0] ?? '',
    )
    expect(reasons(records)).toEqual([`thing ${reason}`])
    expect(modelOf('thing', records).ready).toBe(false)
    expect(modelOf('box', records).ready).toBe(true)
  })

  it('a key through a type that has none, or is not written itself', () => {
    const nameless = compileRecords(
      change(RECORDS, { at: ['record_types', 'box', 'key'], set: [] }),
    )
    expect(reasons(nameless)).toEqual(['part box: key_target', 'thing box: key_target'])
    const wrong = f('text', { pattern: '(' })
    const broken = compileRecords(
      change(RECORDS, { at: ['record_types', 'box', 'fields', 'box_no'], set: wrong }),
    )
    expect(['box', 'part', 'thing'].map((t) => modelOf(t, broken).ready)).toEqual([
      ...[false, false, false],
    ])
  })

  it('a default out of use is told, and records are opened without it', () => {
    const model = thingWith({ colour: f('choice', { options: 'colours', default: 'old' }) })
    expect(model.ready).toBe(true)
    expect(valuesOf(create({}, { model })).data).not.toHaveProperty('colour')
    const set = f('choice', { options: 'colours', default: 'old' })
    expect(reasons(withField(set, 'fields', 'colour'))).toEqual(['thing colour: default_inactive'])
  })
})

describe('the ready packages', () => {
  const real = compileRecords(readRealDefinition())

  it('every record type can be written', () => {
    expect(real.problems).toEqual([])
    expect(real.types.size).toBeGreaterThan(25)
    expect([...real.types.values()].filter(({ ready }) => !ready)).toEqual([])
    const keyed = [...real.types.values()].filter(({ key }) => key.length > 0)
    expect([...real.keyOrder].sort()).toEqual(keyed.map(({ id }) => id).sort())
  })

  it('a weld says its drawing once, and its welders stand in numbered places', () => {
    const weld = modelOf('weld', real)
    expect(weld.key.map(({ field: name, repeats }) => [name, repeats])).toEqual([
      ...[
        ['iso', null],
        ['spool', 0],
      ],
      ['weld_no', null],
    ])
    expect(weld.fields.get('welders')).toMatchObject({ slots: true, max: 4 })
    const values = { iso: { id: '00000000-0000-4000-8000-000000000001' }, weld_no: ' W01 ' }
    const wrong = told(create({ ...values, mark: null }, { model: weld }))
    expect(wrong).toContain('mark: unknown_field')
  })
})

describe('the result', () => {
  it('does not change with the definition it was made of, and nobody changes it', () => {
    const source = structuredClone(RECORDS)
    const records = compileRecords(source)
    const types = source['record_types'] as Record<string, Record<string, unknown>>
    Reflect.deleteProperty(types, 'thing')
    const model = modelOf('thing', records)
    const write = (action: () => unknown): void => {
      expect(action).toThrow(TypeError)
    }
    write(() => (records.types as Map<string, unknown>).delete('thing'))
    write(() => (model.fields as Map<string, unknown>).set('x', {}))
    write(() => ((model as { ready: boolean }).ready = false))
    write(() => ((model.key as unknown[])[0] = {}))
    const reason = model.fields.get('reason') as { visibleWhen: { path: string } }
    write(() => (reason.visibleWhen.path = 'x'))
    const colour = model.fields.get('colour') as unknown as { options: Map<string, boolean> }
    write(() => {
      colour.options.clear()
    })
  })
})

describe('a path', () => {
  const found = (path: string, type = 'thing'): unknown => {
    const at = fieldAtPath(compiled, type, path)
    return at && [at.field.path, at.item, at.index, at.linked]
  }

  it('is followed through groups and links', () => {
    expect(found('mark')).toEqual(['mark', null, null, false])
    expect(found('left.heat')).toEqual(['ends.heat', 'left', null, false])
    expect(found('part.box.box_no')).toEqual(['box_no', null, null, true])
    expect(found('twin.right.heat')).toEqual(['ends.heat', 'right', null, true])
    expect(found('places[3]')).toEqual(['places', null, 3, false])
    expect(found('places[0].name')).toEqual(['name', null, null, true])
  })

  it.each([
    ...['', 'nope', 'left', 'left.nope', 'right.only_left', 'ends.heat', 'mark.x', 'mark[0]'],
    ...['places[4]', 'twin[0]', 'box.nope', 'crew.hours', 'left[0].heat', 'constructor'],
    `twin.${'twin.'.repeat(60)}mark`,
  ])('%s: none', (path) => {
    expect(found(path)).toBeNull()
    expect(found('mark', 'nope')).toBeNull()
  })
})

it('takes a definition as it comes from the database, keys in any order', () => {
  const turned = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(turned)
    if (typeof value !== 'object' || value === null) return value
    const entries = Object.entries(value).reverse()
    return Object.fromEntries(entries.map(([key, inner]) => [key, turned(inner)]))
  }
  const other = compileRecords(turned(RECORDS) as JsonObject)
  expect(modelOf('thing', other).key).toEqual(thing.key)
  expect([...other.keyOrder].sort()).toEqual([...compiled.keyOrder].sort())
})
