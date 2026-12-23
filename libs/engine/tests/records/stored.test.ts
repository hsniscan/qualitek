// A stored value as its field reads it today (decision 0019 §2): what a request may store is read back as it is, and
// what a field of another type has left behind is none.
import { describe, expect, it } from 'vitest'
import type { JsonValue } from '@qualitek/definition'
import { checkValue } from '../../src/index.ts'
import { storedValue } from '../../src/records/model/stored.ts'
import type { PartField, ValueField } from '../../src/records/model/types.ts'
import { id, thing } from './made-up.ts'

const field = (name: string): PartField => {
  const found = thing.fields.get(name)
  if (found === undefined || 'to' in found || found.type === 'table' || found.type === 'group')
    throw new Error(name)
  return found
}

const GOOD: readonly (readonly [string, JsonValue])[] = [
  ['mark', 'M1'],
  ['remark', 'a\nb'],
  ['weight', 0],
  ['any_number', -3.5],
  ['day', '2024-02-29'],
  ['moment', '2026-12-23T09:15:00.000Z'],
  ['sure', false],
  ['colour', 'red'],
  ['colours', ['red', 'blue']],
  ['maker', id(1)],
  ['by', id(2)],
  ['span', { from: 1, to: 2 }],
]

describe('a value', () => {
  it.each(GOOD)('%s: what is stored of a request is read back as it is', (name, value) => {
    const checked = checkValue(field(name) as ValueField, value, undefined)
    expect(checked).toEqual({ value })
    expect(storedValue(field(name), value)).toEqual(value)
  })

  it.each<readonly [string, readonly JsonValue[]]>([
    ['mark', [1, true, ['M1'], { a: 1 }]],
    ['weight', ['1', true, [1], {}]],
    ['day', ['2026-02-30', '23.12.2026', 20261223, '2026-12-23T09:15:00.000Z']],
    ['moment', ['2026-12-23', '2026-12-23T12:15:00+03:00', 1]],
    ['sure', ['true', 0, []]],
    ['colour', [['red'], 1, {}]],
    ['colours', [[], [1], {}, 3]],
    ['maker', ['Rakip Firma', 7, [id(1)], '']],
    ['by', ['ali@example.test', { id: id(1) }]],
    ['span', [[1, 2], { from: 1 }, { from: '1', to: '2' }, 5]],
  ])('%s: one of another type is none', (name, values) => {
    for (const value of values)
      expect(storedValue(field(name), value), JSON.stringify(value)).toBeNull()
  })

  it('one option of a field that takes several now is one of them', () => {
    expect(storedValue(field('colours'), 'red')).toEqual(['red'])
    expect(storedValue(field('colours'), ['red', 5])).toEqual(['red'])
  })

  it('of a field nobody writes there is none, but for the number the engine gave', () => {
    expect(storedValue(field('thing_seq'), 'T-001')).toBe('T-001')
    for (const name of ['counted', 'plan', 'created_by', 'picture'])
      expect(storedValue(field(name), id(3)), name).toBeNull()
  })

  it('missing and null are the same nothing', () => {
    for (const [name] of GOOD)
      for (const value of [undefined, null]) expect(storedValue(field(name), value)).toBeNull()
  })
})
