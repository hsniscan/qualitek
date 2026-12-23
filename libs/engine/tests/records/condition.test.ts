// Conditions read from a definition and decided in memory (decision 0019 §1): every operator on every kind of value,
// what an empty value does, references, and what cannot be told.
import { describe, expect, it } from 'vitest'
import type { JsonValue } from '@qualitek/definition'
import { evaluate, UNKNOWN } from '../../src/index.ts'
import type { Condition } from '../../src/index.ts'
import { compileCondition } from '../../src/records/model/condition.ts'
import type { ReadAs } from '../../src/records/model/types.ts'
import { CLOCK, create, f, thingWith, told, update } from './made-up.ts'

const place = {
  settings: { limit: { value: 5 }, list: { value: ['a', 'b'] }, bare: { value: [] } },
  siblings: new Set(['near']),
  asOf: (path: string): ReadAs => TYPES[path] ?? 'text',
}
const TYPES: Readonly<Record<string, ReadAs>> = {
  ...{ num: 'number', zero: 'number', other: 'number', no: 'boolean', later: 'number' },
  ...{ day: 'date', moment: 'datetime', many: 'choice', none: 'choice', option: 'choice' },
}
const compile = (c: JsonValue): Condition => compileCondition(c, place)
const VALUES: Readonly<Record<string, JsonValue | null>> = {
  ...{ text: 'Kök Pasosu', num: 5, zero: 0, no: false, day: '2026-12-23', empty: null },
  ...{ moment: '2026-12-23T09:15:00.000Z', many: ['a', 'b'], none: [], other: 5, option: 'blue' },
}
const decide = (c: JsonValue): boolean | null =>
  evaluate(compile(c), {
    read: (path) => (path === 'later' ? UNKNOWN : VALUES[path]),
    clock: CLOCK,
  })
const asks = (field: string, op: string, value: JsonValue): boolean | null =>
  decide({ field, [op]: value })

describe('one field', () => {
  it.each<[string, string, JsonValue, boolean]>([
    ['text', 'is', 'Kök Pasosu', true],
    ['text', 'is', 'kök pasosu', false],
    ['text', 'is', null, false],
    ['text', 'is_not', 'x', true],
    ['text', 'is_not', null, true],
    ['text', 'in', ['x', 'Kök Pasosu'], true],
    ['text', 'in', ['x', null], false],
    ['text', 'in', [], false],
    ['text', 'contains', 'PASO', true],
    ['text', 'contains', 'dolgu', false],
    ['num', 'is', 5, true],
    ['num', 'is', '5', false],
    ['num', 'gt', 4.9, true],
    ['num', 'gt', 5, false],
    ['num', 'gte', 5, true],
    ['num', 'lt', 5, false],
    ['num', 'lte', 5, true],
    ['num', 'lt', 'x', false],
    ['zero', 'is', null, false],
    ['zero', 'is_not', null, true],
    ['no', 'is', false, true],
    ['no', 'is', null, false],
    ['day', 'is', '2026-12-23', true],
    ['day', 'lt', '2027-01-01', true],
    ['day', 'gt', '2026-12-22', true],
    ['moment', 'is', '2026-12-23T12:15:00+03:00', true],
    ['moment', 'gt', '2026-12-23', false],
    ['moment', 'gt', '2026-12-22', true],
    ['moment', 'gte', '2026-12-23', true],
    ['moment', 'lte', '2026-12-23', true],
    ['moment', 'is', '2026-12-23', true],
    ['moment', 'is_not', '2026-12-23', false],
    ['moment', 'lte', '2026-12-22', false],
    ['moment', 'lt', '2026-12-23', false],
    ['moment', 'lt', '2026-12-24', true],
    ['many', 'is', 'a', true],
    ['many', 'is_not', 'a', false],
    ['many', 'is_not', 'c', true],
    ['many', 'in', ['c', 'b'], true],
    ['many', 'contains', 'b', true],
    ['many', 'contains', 'B', false],
    ['many', 'is', null, false],
    ['option', 'contains', 'blue', true],
    ['option', 'contains', 'lu', false],
    ['text', 'contains', '\u200d', false],
    ['text', 'contains', '', false],
  ])('%s %s %j: %s', (field, op, value, expected) => {
    expect(asks(field, op, value)).toBe(expected)
  })

  it('a text is looked up without what joins an emoji, and compared with it', () => {
    const note = (op: string, value: string): boolean | null => {
      const read = (): string => 'Usta 👷\u200d♂\ufe0f baktı'
      return evaluate(compile({ field: 'note', [op]: value }), { read, clock: CLOCK })
    }
    expect(note('contains', '👷♂ BAKTI')).toBe(true)
    expect(note('contains', '♂\ufe0e b')).toBe(true)
    expect(note('is', 'Usta 👷♂ baktı')).toBe(false)
  })

  it('without a value: only "no value" and "not this one" hold', () => {
    for (const field of ['empty', 'none', 'nowhere']) {
      expect(asks(field, 'is', null)).toBe(true)
      expect(asks(field, 'is_not', null)).toBe(false)
      expect(asks(field, 'is', 'a')).toBe(false)
      expect(asks(field, 'is_not', 'a')).toBe(true)
      expect(asks(field, 'in', ['a', null])).toBe(true)
      expect(asks(field, 'in', ['a'])).toBe(false)
      for (const op of ['gt', 'gte', 'lt', 'lte', 'contains'])
        for (const value of [0, null, '']) expect(asks(field, op, value), op).toBe(false)
    }
    // the comparison is what has no answer, not the row
    expect(decide({ not: { field: 'empty', gt: 1 } })).toBe(true)
  })
})

describe('what a value is', () => {
  const decides = (as: ReadAs, value: JsonValue, op: string, asked: JsonValue): boolean | null =>
    evaluate(compileCondition({ field: 'x', [op]: asked }, { ...place, asOf: () => as }), {
      read: () => value,
      clock: CLOCK,
    })

  it('says its field, not how it looks', () => {
    const [moment, same] = ['2026-12-23T06:00:00.000Z', '2026-12-23T09:00:00+03:00']
    expect(decides('datetime', moment, 'is', same)).toBe(true)
    for (const as of ['text', 'choice', 'any'] as const) {
      expect(decides(as, moment, 'is', same), as).toBe(false)
      expect(decides(as, moment, 'is', moment), as).toBe(true)
      expect(decides(as, moment, 'is', '2026-12-23'), as).toBe(false)
    }
    expect(decides('text', '2026-12-23', 'is', 'today')).toBe(true)
  })

  it('a moment without a zone is none: it would be another one on every server', () => {
    const naked = '2026-12-23T09:00:00'
    expect(decides('datetime', '2026-12-23T06:00:00.000Z', 'is', naked)).toBeNull()
    expect(decides('text', naked, 'is', naked)).toBe(true)
  })

  it('one of another type, from an older definition, is no value', () => {
    for (const [as, value] of [
      ...([
        ['number', '5'],
        ['date', 'x'],
        ['date', '2026-02-30'],
        ['datetime', '2026-12-23'],
      ] as const),
      ...([
        ['boolean', 'true'],
        ['text', 5],
        ['datetime', '2026-12-23T09:00:00+03:00'],
      ] as const),
    ]) {
      expect(decides(as, value, 'is', null), `${as} ${String(value)}`).toBe(true)
      expect(decides(as, value, 'is', value), `${as} ${String(value)}`).toBe(false)
    }
  })

  it('texts of no known type stand in the order of their characters', () => {
    expect(decides('any', 'b', 'gt', 'a')).toBe(true)
    expect(decides('any', 'a', 'gt', 'B')).toBe(true)
    expect(decides('any', 'ab', 'gt', 'a')).toBe(true)
    // not by the halves of a pair, which would put it before the last letters of the first plane
    expect(decides('any', '😀', 'gt', '\uffee')).toBe(true)
    expect(decides('any', '10', 'lt', '9')).toBe(true)
    expect(decides('any', 10, 'lt', 9)).toBe(false)
  })

  it('in a record: the type comes from the definition, through a group too', () => {
    const when = {
      required: true,
      visible_when: { field: 'size', is: '2026-12-23T09:00:00+03:00' },
    }
    const model = thingWith({ code: f('text', when) })
    expect(told(create({ size: '2026-12-23T06:00:00.000Z' }, { model }))).toEqual([])
    expect(told(create({ size: '2026-12-23T09:00:00+03:00' }, { model }))).toEqual([
      'code: required',
    ])
    const at = thingWith({
      code: f('text', { ...when, visible_when: { field: 'moment', is: '2026-12-23' } }),
    })
    expect(told(create({ moment: '2026-12-22T21:00:00Z' }, { model: at }))).toEqual([
      'code: required',
    ])
    const heat = { field: 'left.heat', is: '2026-12-23' }
    const inGroup = thingWith({ code: f('text', { ...when, visible_when: heat }) })
    const ends = { left: { heat: '2026-12-23T00:00:00.000Z' } }
    expect(told(create({ ends }, { model: inGroup }))).toEqual([])
    expect(
      told(update({ code: null }, { data: { ends: { left: { heat: 5 } } } }, { model: inGroup })),
    ).toEqual([])
  })
})

describe('what it is compared with', () => {
  it('a setting, today, another field of the record', () => {
    expect(asks('num', 'gte', 'settings.limit')).toBe(true)
    expect(asks('num', 'gt', 'settings.limit')).toBe(false)
    expect(asks('many', 'in', 'settings.list')).toBe(true)
    expect(asks('text', 'in', 'settings.list')).toBe(false)
    // a list somebody emptied means none: not those without a value either
    for (const field of ['text', 'many', 'empty', 'none', 'nowhere']) {
      expect(asks(field, 'in', 'settings.bare'), field).toBe(false)
      expect(decide({ not: { field, in: 'settings.bare' } }), field).toBe(true)
    }
    expect(asks('day', 'is', 'today')).toBe(true)
    expect(asks('day', 'lt', 'today')).toBe(false)
    expect(asks('num', 'is', 'this.other')).toBe(true)
    expect(asks('num', 'is', 'this.zero')).toBe(false)
    expect(asks('empty', 'is', 'this.empty')).toBe(true)
  })

  it('a bare name in a group is a field of the same item', () => {
    expect(compile({ field: 'near', is: 'a' })).toEqual({
      ...{ op: 'is', path: '{method}.near', as: 'text', to: [{ is: 'fixed', value: 'a' }] },
    })
    expect(compile({ field: 'far', is: 'a' })).toMatchObject({ path: 'far' })
  })
})

describe('what cannot be told', () => {
  const yes = { field: 'num', is: 5 }
  const no = { field: 'num', is: 6 }
  const later = { field: 'later', is: 5 }

  it('is neither true nor false, also turned round', () => {
    expect(decide(later)).toBeNull()
    expect(decide({ not: later })).toBeNull()
    expect(asks('later', 'is', null)).toBeNull()
    expect(asks('num', 'is', 'this.later')).toBeNull()
  })

  it('only counts when the rest does not decide', () => {
    expect(decide({ all: [yes, later] })).toBeNull()
    expect(decide({ all: [later, no] })).toBe(false)
    expect(decide({ any: [no, later] })).toBeNull()
    expect(decide({ any: [later, yes] })).toBe(true)
    expect(decide({ all: [yes, { not: no }] })).toBe(true)
    expect(decide({ any: [no, { all: [yes, no] }] })).toBe(false)
  })

  it.each<[string, JsonValue]>([
    ['a setting nobody has', { field: 'num', is: 'settings.nope' }],
    ['a list with one', { field: 'num', in: ['settings.nope', 1] }],
    ['the record a rule began with', { field: 'num', is: 'source.num' }],
    ['the record itself', { field: 'num', is: 'this' }],
    ['the item of a rollup', { field: 'num', is: '{method}' }],
    ['other records', { related: 'job', count: { gt: 1 } }],
    ['each linked record', { each: 'many', field: 'num', is: 5 }],
    ['what two lists share', { field: 'many', shares: 'this.many' }],
    ['two questions in one', { field: 'num', gt: 1, lt: 9 }],
    ['no question', { field: 'num' }],
    ['no field', { is: 5 }],
    ['no condition', 'x'],
  ])('%s', (_name, c) => {
    expect(decide(c)).toBeNull()
  })
})
