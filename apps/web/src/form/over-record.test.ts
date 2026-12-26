import type { JsonObject } from '@qualitek/engine/records'
import { describe, expect, it } from 'vitest'
import { TARIFF, withField } from '../test/form-fixtures.ts'
import { readDraft } from './draft.ts'
import {
  columnsOver,
  fieldsOf,
  formOver,
  hasMore,
  isSameEntry,
  isSameValue,
  keyOf,
  markOf,
  standsIn,
} from './over-record.ts'
import type { Draft, FormDefinition, FormField } from './types.ts'

// The window over a record that is there, without a page: what stands in it, what of it is sent, and what is marked.

const VALUES = {
  ...{ shapes: ['tube', 'box'], regions: [], width_min: 1.5, width_max: null, note: null },
  rates: { road: { percent: 100 }, air: { percent: null } },
}
const can = (writable: readonly string[]): object => ({ delete: false, assign: false, writable })
const ALL = ['shapes', 'regions', 'width_min', 'width_max', 'note', 'rates.percent']
const record = (more: object = {}): Parameters<typeof formOver>[1] =>
  ({ values: VALUES, closed: [], can: can(ALL), ...more }) as Parameters<typeof formOver>[1]
const over = (
  typed: Draft,
  one = record(),
  form: FormDefinition = TARIFF,
): ReturnType<typeof readDraft> => {
  const stands = standsIn(form, one, 'tr')
  const own = formOver(form, one, new Set(Object.keys(typed)), 'tr')
  return readDraft(own, { ...stands.entries, ...typed }, 'tr', stands)
}
const fieldAt = (form: FormDefinition, key: string): FormField | undefined =>
  fieldsOf(form).find((field) => keyOf(field) === key)

describe('what stands in it', () => {
  it('is written as it would be typed, and nothing stands where there is nothing', () => {
    expect(standsIn(TARIFF, record(), 'tr').entries).toEqual({
      ...{ shapes: ['tube', 'box'], width_min: '1,5', 'rates.percent[road]': '100' },
    })
  })

  it('untouched is no change, whatever the order of several options or the rule of today', () => {
    expect(over({})).toMatchObject({ changes: [], problems: new Map() })
    expect(over({ shapes: ['box', 'tube'] }).changes).toEqual([])
    expect(over({ width_min: ' 1.5 ' }).changes).toEqual([])
    const narrow = record({ values: { ...VALUES, rates: { road: { percent: 400 } } } })
    expect(over({ note: 'n' }, narrow)).toMatchObject({ problems: new Map() })
    expect(over({ 'rates.percent[road]': '401' }, narrow).problems.size).toBe(1)
  })

  it('what is another value is sent, and what was emptied as nothing', () => {
    expect(over({ width_min: '', width_max: '4', 'rates.percent[air]': '5' }).changes).toEqual([
      { spot: { field: 'width_min', item: undefined }, value: null },
      { spot: { field: 'width_max', item: undefined }, value: 4 },
      { spot: { field: 'rates.percent', item: 'air' }, value: 5 },
    ])
  })

  it('all of the record is asked, with what stands in no box', () => {
    // the only rate is one of an item that is out of use
    const mule = { ...VALUES, rates: { mule: { percent: 7 } } }
    const none = { ...VALUES, rates: { mule: { percent: null } } }
    expect(over({ note: 'n' }, record({ values: mule })).saysNothing).toBe(false)
    expect(over({ note: 'n' }, record({ values: none })).saysNothing).toBe(true)
    expect(over({ width_max: '1' }).reversed).toEqual(new Set(['width_min']))
  })
})

describe('whom the record shows less', () => {
  it('what is closed on it is not there, nor what says something of it', () => {
    const own = formOver(TARIFF, record({ closed: ['width_max', 'rates'] }), new Set(), 'tr')
    expect(fieldsOf(own).map(({ path }) => path)).toEqual([
      ...['shapes', 'width_min', 'regions', 'note'],
    ])
    expect(own).toMatchObject({ sentence: null, ranges: [], lookups: [], oneOf: [] })
  })

  it('what they may not write has a text; what nobody could put right holds nothing up', () => {
    const own = formOver(TARIFF, record({ can: can(['note']) }), new Set(), 'tr')
    expect(fieldAt(own, 'width_min')?.fixed).toBe('1,5 inç')
    expect(fieldAt(own, 'regions')?.fixed).toBe('Hepsi')
    expect(fieldAt(own, 'width_max')?.fixed).toBe('boş')
    expect(fieldAt(own, 'note')?.fixed).toBeUndefined()
    expect(own).toMatchObject({ ranges: [], oneOf: [] })
  })

  it('without a word of what they may do they write nothing', () => {
    const own = formOver(TARIFF, record({ can: undefined }), new Set(), 'tr')
    expect(fieldsOf(own).every(({ fixed }) => fixed !== undefined)).toBe(true)
  })

  it('what was typed keeps its box, whatever has become of the record since', () => {
    const one = record({ can: can([]), closed: ['regions'] })
    const own = formOver(TARIFF, one, new Set(['regions', 'note']), 'tr')
    expect(fieldAt(own, 'regions')).toMatchObject({ path: 'regions' })
    expect(fieldAt(own, 'regions')?.fixed).toBeUndefined()
    expect(fieldAt(own, 'note')?.fixed).toBeUndefined()
    expect(fieldAt(own, 'shapes')?.fixed).toBe('Rulo (RL), Kutu (KT)')
  })

  it.each([
    ['a day', 'date', '2026-12-05', '05.12.2026'],
    ['a yes', 'boolean', true, 'Evet'],
    ['a link', 'link', { items: [{ id: 'a', key: 'ISO-1' }], hasHidden: false }, 'ISO-1'],
    ['a company', 'party', { id: 'p', name: 'Taraf Bir' }, 'Taraf Bir'],
  ])('%s has no box yet, and is read all the same', (_name, type, value, text) => {
    const field = { path: 'by', label: { tr: 'Alan' }, rule: { type, required: true } }
    const form = withField(TARIFF, field)
    const one = record({ values: { ...VALUES, by: value }, can: can([...ALL, 'by']) })
    expect(fieldAt(formOver(form, one, new Set(), 'tr'), 'by')?.fixed).toBe(text)
    expect(over({}, one, form).problems.size).toBe(0)
  })
})

it('more is said to be there only where something is, and the person may know of it', () => {
  const form = { ...TARIFF, elsewhere: [{ path: 'rates.percent', item: 'mule' }] }
  const mule = { ...VALUES, rates: { mule: { percent: 0 } } }
  expect(hasMore(form, record())).toBe(false)
  expect(hasMore(form, record({ values: mule }))).toBe(true)
  expect(hasMore(form, record({ values: mule, closed: ['rates'] }))).toBe(false)
  expect(hasMore(TARIFF, record({ values: mule }))).toBe(false)
})

it('an answer is asked for with the fields as a view names them, and no more of them than the server takes', () => {
  const form = { ...TARIFF, elsewhere: [{ path: 'rates.percent', item: 'mule' }] }
  const columns = columnsOver(form, ['no', 'road.percent'])
  expect(columns.slice(0, 5)).toEqual([
    'shapes',
    'width_min',
    'width_max',
    'regions',
    'road.percent',
  ])
  expect(columns).toEqual([...new Set(columns)])
  expect(columns.slice(-2)).toEqual(['mule.percent', 'no'])
  const many = Array.from({ length: 300 }, (_, n) => `c${String(n)}`)
  expect(columnsOver(form, many)).toHaveLength(200)
})

describe('what somebody else has changed', () => {
  const was = { values: VALUES as unknown as JsonObject, entries: {} }
  const now = standsIn(
    TARIFF,
    record({ values: { ...VALUES, width_min: 4, regions: ['north'], note: 'N' } }),
    'tr',
  )
  const mark = (key: string, entry = now.entries[key]): ReturnType<typeof markOf> => {
    const field = fieldAt(TARIFF, key)
    if (field === undefined) throw new Error('no field')
    return markOf(field, { was, stands: now, entry }, 'tr')
  }
  it('is told with what was there where nothing was typed, and else with what is there now', () => {
    expect(mark('width_min')).toEqual({ is: 'new', before: '1,5' })
    expect(mark('width_min', '8')).toEqual({ is: 'other', now: '4' })
    expect(mark('regions')).toEqual({ is: 'new', before: 'Hepsi' })
    expect(mark('note')).toEqual({ is: 'new', before: null })
    expect(mark('width_max')).toBeNull()
    expect(mark('width_max', '9')).toBeNull()
  })
})

it('two values or two texts are the same as far as they say the same', () => {
  expect(isSameValue(null, undefined)).toBe(true)
  expect(isSameValue([], null)).toBe(true)
  expect(isSameValue(['a', 'b'], ['b', 'a'])).toBe(true)
  expect(isSameValue(['a'], ['a', 'b'])).toBe(false)
  expect(isSameValue(0, null)).toBe(false)
  expect(isSameEntry('', undefined)).toBe(true)
  expect(isSameEntry([], undefined)).toBe(true)
  expect(isSameEntry('1', '1,0')).toBe(false)
})
