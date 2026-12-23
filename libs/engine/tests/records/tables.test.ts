// The rows of a table in a request (decision 0019 §2, "Tablo"): added freely, or one for each option of a list.
import { describe, expect, it } from 'vitest'
import type { TableChange } from '../../src/index.ts'
import { create, id, told, thingWithTrue, update, valuesOf } from './made-up.ts'

const ROW = id(700)
const now = { rows: { readings: new Map([[ROW, { point: 'a', value: 1, who: id(9) }]]) } }
const inNew = (field: string, raw: unknown): TableChange | undefined =>
  valuesOf(create({ [field]: raw })).tables.get(field)
const wrong = (raw: unknown): string[] => told(update({ readings: raw }, now))

describe('rows that are added freely', () => {
  it('a new row gets its defaults, a changed one only what is written', () => {
    const readings = {
      add: [
        { point: ' b ', value: 2.5 },
        { point: 'c', unit: null },
      ],
      update: [{ row: ROW, values: { value: null } }],
    }
    const values = valuesOf(update({ readings }, now))
    expect(values.tables.get('readings')).toEqual({
      form: 'free',
      add: [
        { values: { point: 'b', value: 2.5 }, filled: { unit: 'mm' } },
        { values: { point: 'c', unit: null }, filled: {} },
      ],
      update: [{ row: ROW, values: { value: null } }],
      remove: [],
    })
    expect(inNew('readings', { add: [] })).toMatchObject({ add: [], update: [], remove: [] })
  })

  it('needs its required cells', () => {
    expect(wrong({ add: [{ value: 1 }, { point: 'b' }, { point: '' }] })).toEqual([
      'readings.point[#0]: required',
      'readings.point[#2]: required',
    ])
    expect(wrong({ update: [{ row: ROW, values: { point: null } }] })).toEqual([
      `readings.point[${ROW}]: required`,
    ])
  })

  it('says which cell is wrong', () => {
    expect(wrong({ add: [{ point: 'b', value: 1.25, depth: 1 }] })).toEqual([
      'readings.value[#0]: too_many_decimals',
      'readings.depth[#0]: unknown_field',
    ])
  })

  it('only rows of this record, each named once', () => {
    const other = id(701)
    expect(wrong({ remove: [other] })).toEqual([`readings[${other}]: unknown_field`])
    expect(wrong({ update: [{ row: other, values: {} }] })).toEqual([
      `readings[${other}]: unknown_field`,
    ])
    expect(wrong({ remove: [ROW], update: [{ row: ROW, values: {} }] })).toEqual([
      `readings[${ROW}]: duplicate`,
    ])
    expect(wrong({ remove: [ROW.toUpperCase(), ROW] })).toEqual([`readings[${ROW}]: duplicate`])
    expect(told(create({ readings: { remove: [ROW] } }))).toEqual([
      `readings[${ROW}]: unknown_field`,
    ])
  })

  it('at most two hundred of them', () => {
    const rows = (n: number): object => ({ add: Array.from({ length: n }, () => ({ point: 'p' })) })
    expect(wrong(rows(200))).toEqual([])
    expect(wrong(rows(201))).toEqual(['readings: too_many'])
  })

  it.each([
    ['nothing said', null],
    ['a list', [{ point: 'a' }]],
    ['an unknown key', { add: [], rows: [] }],
    ['a list that is none', { add: { point: 'a' } }],
    ['the form of the other tables', { set: {} }],
    ['a row that is none', { remove: ['1'] }],
    ['a change without values', { update: [{ row: ROW }] }],
    ['a change with more', { update: [{ row: ROW, values: {}, position: 1 }] }],
  ])('%s: refused', (_name, raw) => {
    expect(wrong(raw)).toEqual(['readings: wrong_type'])
  })

  it('a new row that is no object, and which', () => {
    expect(wrong({ add: [{ point: 'a' }, 'b'] })).toEqual(['readings[#1]: wrong_type'])
    expect(wrong({ update: [{ row: ROW, values: 5 }] })).toEqual([`readings[${ROW}]: wrong_type`])
  })

  it('asks the database about new people only', () => {
    const readings = {
      add: [{ point: 'b', who: id(8) }],
      update: [{ row: ROW, values: { who: id(9) } }],
    }
    expect(valuesOf(update({ readings }, now)).asks).toEqual([
      { of: 'user', id: id(8), roles: null, place: { path: 'readings.who', index: 0 } },
    ])
  })
})

describe('a row for each option', () => {
  it('is named by the option', () => {
    expect(inNew('limits', { set: { left: { top: 1 }, right: {} } })).toEqual({
      form: 'items',
      set: new Map([
        ['left', { values: { top: 1 }, filled: {} }],
        ['right', { values: {}, filled: {} }],
      ]),
    })
  })

  it('has no other rows and no other form', () => {
    expect(told(create({ limits: { set: { top: { top: 1 } } } }))).toEqual([
      'limits[top]: unknown_field',
    ])
    const forms = [{ add: [] }, { set: [] }, {}, null, { set: {}, add: [] }]
    for (const raw of forms) expect(told(create({ limits: raw }))).toEqual(['limits: wrong_type'])
    expect(told(create({ limits: { set: { left: null } } }))).toEqual(['limits[left]: wrong_type'])
    expect(told(create({ limits: { set: { left: { top: 'x' } } } }))).toEqual([
      'limits.top[left]: wrong_type',
    ])
  })
})

describe('a table of a record', () => {
  it('that is required has a row in a new record', () => {
    const model = thingWithTrue('fields', 'readings', 'required')
    for (const raw of [{}, { readings: { add: [] } }])
      expect(told(create(raw, { model }))).toEqual(['readings: required'])
    expect(told(create({ readings: { add: [{ point: 'a' }] } }, { model }))).toEqual([])
  })

  it('is written as a whole when a row comes or goes, and cell by cell otherwise', () => {
    const paths = (readings: object): string[] =>
      Object.keys(valuesOf(update({ readings }, now)).asked).sort()
    expect(paths({ add: [{ point: 'a' }] })).toEqual(['readings'])
    expect(paths({ remove: [ROW] })).toEqual(['readings'])
    expect(paths({ update: [{ row: ROW, values: { value: 2 } }] })).toEqual(['readings.value'])
    expect(Object.keys(valuesOf(update({ limits: { set: { left: { top: 1 } } } })).asked)).toEqual([
      'limits.top',
    ])
  })
})
