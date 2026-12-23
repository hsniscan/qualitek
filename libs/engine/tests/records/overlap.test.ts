// Whether two rows of a rule table can fit one record (decision 0023 §2), on made-up rows.
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import { canFitOne } from '../../src/records/model/overlap.ts'
import type { LookupMatch } from '../../src/records/model/overlap.ts'

const LOOKUP: LookupMatch = {
  match: [{ in: 'shapes' }, { from: 'low', to: 'high' }, { same: 'zone' }],
  highest: true,
}
const both = (one: JsonObject, other: JsonObject): boolean => {
  const found = canFitOne(LOOKUP, one, other)
  // of two rows neither comes first
  expect(canFitOne(LOOKUP, other, one)).toBe(found)
  return found
}

describe('two rows', () => {
  it.each<[string, JsonObject, JsonObject]>([
    ['that say nothing', {}, {}],
    ['of which one says nothing', {}, { shapes: ['box'], low: 2, high: 4, zone: 'north' }],
    ['with an option in common', { shapes: ['box', 'tube'] }, { shapes: ['tube', 'bag'] }],
    ['with an empty list', { shapes: [] }, { shapes: ['tube'] }],
    ['whose ranges meet at one value: both ends belong to them', { high: 2 }, { low: 2 }],
    ['one range inside the other', { low: 1, high: 9 }, { low: 3, high: 4 }],
    ['open at the same end', { low: 1 }, { low: 30 }],
    ['of the same value', { zone: 'north' }, { zone: 'north' }],
    ['that compare different criteria', { shapes: ['box'] }, { low: 3 }],
    ['with 0 as an end', { low: 0, high: 0 }, { low: 0 }],
    ['with null for what is empty', { shapes: null, low: null }, { shapes: ['box'], low: 1 }],
  ])('%s can fit one record', (_name, one, other) => {
    expect(both(one, other)).toBe(true)
  })

  it.each<[string, JsonObject, JsonObject]>([
    ['without an option in common', { shapes: ['box'] }, { shapes: ['tube'] }],
    ['whose ranges do not meet', { high: 2 }, { low: 2.01 }],
    ['of different values', { zone: 'north' }, { zone: 'south' }],
    [
      'that differ in one criterion of three',
      { shapes: ['box'], zone: 'a' },
      { shapes: ['box'], zone: 'b' },
    ],
    ['with 0 as the highest', { high: 0 }, { low: 1 }],
    ['of which one has its ends the wrong way round', { low: 6, high: 2 }, {}],
  ])('%s cannot', (_name, one, other) => {
    expect(both(one, other)).toBe(false)
  })

  it('compares days in their order', () => {
    expect(both({ high: '2026-09-30' }, { low: '2026-10-01' })).toBe(false)
    expect(both({ high: '2026-10-01' }, { low: '2026-10-01' })).toBe(true)
  })

  it('looks at one end alone when the rule has no other', () => {
    const lookup: LookupMatch = { match: [{ from: 'low' }], highest: true }
    expect(canFitOne(lookup, { low: 5, high: 1 }, { low: 9 })).toBe(true)
  })
})
