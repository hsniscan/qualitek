// A filter of a person (decision 0019 §1): its form, its limits, and of a value only the type.
import { describe, expect, it } from 'vitest'
import { fieldAtPath, readFilter } from '../../src/index.ts'
import type { ReadFilter } from '../../src/index.ts'
import { compiled, id, ZONE } from './made-up.ts'

const HIDDEN = 'code'
const read = (raw: unknown): ReadFilter =>
  readFilter(raw, (path) => (path === HIDDEN ? null : fieldAtPath(compiled, 'thing', path)), ZONE)
const answer = (raw: unknown): unknown => {
  const got = read(raw)
  return got.ok ? 'ok' : got.code
}
const ask = (field: string, op: string, value: unknown): object => ({ field, [op]: value })
/** What the value became. */
const stored = (field: string, op: string, value: unknown): unknown => {
  const got = read(ask(field, op, value))
  if (!got.ok) return got.code
  return 'to' in got.filter ? got.filter.to.map((x) => ('value' in x ? x.value : x.is)) : got
}

describe('the value of a filter', () => {
  it.each<[string, string, unknown, unknown]>([
    ['mark', 'is', ' W\u00a001 ', ['W 01']],
    ['mark', 'contains', 'w', ['w']],
    ['remark', 'contains', 'a\r\nb', ['a\nb']],
    ['weight', 'gt', 1e6, [1e6]],
    ['weight', 'is', 0.123, [0.123]],
    ['day', 'gte', '2026-01-01', ['2026-01-01']],
    ['moment', 'gte', '2026-01-01', ['2026-01-01']],
    ['moment', 'lt', '2026-01-01T03:00:00+03:00', ['2026-01-01T00:00:00.000Z']],
    ['sure', 'is', false, [false]],
    // an option out of use, or gone, and a person who left stand on old records
    ['colour', 'is', 'old', ['old']],
    ['colour', 'in', ['gone', null], ['gone', null]],
    ['colours', 'contains', 'red', ['red']],
    ['maker', 'is', id(1).toUpperCase(), [id(1)]],
    ['by', 'is_not', id(2), [id(2)]],
    ['created_by', 'is', id(2), [id(2)]],
    ['created_at', 'gt', '2026-01-01', ['2026-01-01']],
    ['thing_seq', 'contains', 'T-0', ['T-0']],
    ['twin', 'is', { id: id(3) }, [id(3)]],
    ['friends', 'contains', { id: id(3) }, [id(3)]],
    ['places[0]', 'in', [{ id: id(3) }, null], [id(3), null]],
    ['part.box.box_no', 'is', 'B1', ['B1']],
    ['left.heat', 'is', 'a', ['a']],
    ['counted', 'gt', 5, [5]],
    // nobody says what is worked out by a formula: a value of any type, as it comes
    ['counted', 'contains', 'x', ['x']],
    ['counted', 'is', false, [false]],
    ['picture', 'is', null, [null]],
    ['span', 'is_not', null, [null]],
  ])('%s %s %j', (field, op, value, expected) => {
    expect(stored(field, op, value)).toEqual(expected)
  })

  it.each<[string, string, unknown]>([
    ['mark', 'is', 5],
    ['mark', 'is', ''],
    ['mark', 'contains', null],
    ['mark', 'is', 'x'.repeat(501)],
    ['weight', 'is', '5'],
    ['weight', 'gt', null],
    ['weight', 'is', Number.POSITIVE_INFINITY],
    ['day', 'is', '2026-02-30'],
    ['day', 'is', 'today'],
    ['moment', 'is', '2026-01-01T00:00:00'],
    ['maker', 'is', 'Deneme'],
    ['maker', 'is', 'this.maker'],
    ['mark', 'is', 'settings.some_limit'],
    ['mark', 'contains', 'this.size'],
    ['counted', 'is', 'settings.some_limit'],
    // of any type, and still a text the database holds and no longer than a text is
    ['counted', 'is', ''],
    ['counted', 'is', 'x'.repeat(501)],
    ['counted', 'contains', 'a\u0000'],
    ['counted', 'in', ['a', '\ud800']],
    ['counted', 'contains', '\u200d'],
    ['counted', 'gt', Number.NaN],
    ['mark', 'contains', '\u200d'],
    // the database holds no such text
    ['mark', 'is', 'a\u0000'],
    ['mark', 'in', ['a', '\u0000']],
    ['remark', 'contains', 'a\u0000b'],
    ['mark', 'contains', '\ud800'],
    ['colour', 'is', 'red\u0000'],
    ['colours', 'contains', '\udc00'],
    ['thing_seq', 'contains', 'T\u0000'],
    ['twin', 'is', id(3)],
    ['twin', 'is', { id: id(3), key: 'x' }],
    ['twin', 'in', { id: id(3) }],
    ['colour', 'in', 'red'],
    ['colour', 'is', ['red']],
    ['colour', 'in', Array.from({ length: 501 }, () => 'red')],
    ['picture', 'is', id(1)],
    ['span', 'is', { from: 1, to: 2 }],
  ])('%s %s %j: not a value of the field', (field, op, value) => {
    expect(read(ask(field, op, value))).toEqual({ ok: false, code: 'invalid_filter', path: field })
  })

  it('of a word that is a reference in a definition is only a word', () => {
    expect(stored('mark', 'is', 'today')).toEqual(['today'])
    expect(stored('remark', 'contains', 'link.x')).toEqual(['link.x'])
  })

  it('carries what the value is compared as, so that no reader has to guess', () => {
    const got = [
      ask('moment', 'gt', '2026-12-23'),
      ask('moment', 'gt', '2026-12-23T00:00:00Z'),
      ask('mark', 'is', '2026-12-23'),
    ].map(read)
    expect(got).toMatchObject([
      { filter: { as: 'datetime', to: [{ is: 'day' }] } },
      { filter: { as: 'datetime', to: [{ is: 'fixed' }] } },
      { filter: { as: 'text', to: [{ is: 'fixed' }] } },
    ])
  })

  it('keeps the zone its days are in', () => {
    expect(read(ask('moment', 'is', '2026-12-23'))).toMatchObject({ ok: true, timeZone: ZONE })
  })

  it('a field is only asked what makes sense', () => {
    for (const [field, op, value] of [
      ...([
        ['mark', 'gt', 'a'],
        ['colour', 'lt', 'a'],
        ['sure', 'contains', true],
      ] as const),
      ...([
        ['weight', 'contains', 5],
        ['ends', 'is', null],
        ['readings', 'is', null],
      ] as const),
    ])
      expect(answer(ask(field, op, value)), field).toBe('not_filterable')
  })
})

describe('the form of a filter', () => {
  const one = ask('mark', 'is', 'a')

  it('may be nested, and keeps its order', () => {
    const raw = { all: [one, { any: [{ not: one }, ask('sure', 'is', true)] }] }
    expect(read(raw)).toMatchObject({
      filter: { op: 'all', of: [{ op: 'is' }, { op: 'any', of: [{ op: 'not' }, { op: 'is' }] }] },
    })
  })

  it.each<[string, unknown]>([
    ['nothing', null],
    ['a list', [one]],
    ['an empty object', {}],
    ['an empty list', { all: [] }],
    ['no list', { any: one }],
    ['a list under not', { not: [one] }],
    ['two at once', { all: [one], any: [one] }],
    ['two questions of one field', { field: 'weight', gt: 1, lt: 5 }],
    ['no question', { field: 'mark' }],
    ['no field', { is: 'a' }],
    ['each linked record', { ...one, each: 'friends' }],
    ['what two lists share', ask('friends', 'shares', [])],
    ['other records', { related: 'thing', count: { gt: 1 } }],
    ['a name every object has', ask('mark', 'constructor', 'a')],
  ])('%s: refused', (_name, raw) => {
    expect(answer(raw)).toBe('invalid_filter')
    expect(answer({ all: [one, raw] })).toBe('invalid_filter')
  })

  it('a field that is hidden and one that is not there get one answer, without its name', () => {
    for (const field of [HIDDEN, 'nope', 'a'.repeat(5000), 'crew.hours'])
      for (const value of ['a', 5, null])
        expect(read(ask(field, 'is', value))).toEqual({ ok: false, code: 'unknown_field' })
  })

  it('what is doubtful: in any field, or in one the person sees on the record itself', () => {
    expect(read({ has_doubt: true })).toMatchObject({ filter: { op: 'has_doubt', paths: null } })
    // whether any rule asks it is not said
    for (const path of ['day', 'mark', 'left.heat'])
      expect(read({ has_doubt: path })).toMatchObject({
        filter: { op: 'has_doubt', paths: [path] },
      })
    for (const path of [HIDDEN, 'nope', 'a'.repeat(5000)])
      expect(read({ has_doubt: path })).toEqual({ ok: false, code: 'unknown_field' })
    for (const path of ['box', 'box.box_no', 'ends', 'readings'])
      expect(answer({ has_doubt: path }), path).toBe('not_filterable')
    for (const raw of [{ has_doubt: false }, { has_doubt: 5 }, { has_doubt: 'day', is: null }])
      expect(answer(raw)).toBe('invalid_filter')
  })

  it('five levels, fifty conditions, ten of them through a link', () => {
    const nested = (n: number): unknown => (n === 1 ? one : { not: nested(n - 1) })
    expect([answer(nested(5)), answer(nested(6))]).toEqual(['ok', 'invalid_filter'])
    const many = (n: number, what: object): object => ({
      all: Array.from({ length: n }, () => what),
    })
    expect([answer(many(50, one)), answer(many(51, one))]).toEqual(['ok', 'invalid_filter'])
    expect(answer({ any: [many(25, one), many(26, one)] })).toBe('invalid_filter')
    const linked = ask('box.box_no', 'is', 'B')
    expect([answer(many(10, linked)), answer(many(11, linked))]).toEqual(['ok', 'invalid_filter'])
    const five = { any: [many(5, linked), many(6, linked)] }
    expect(answer(five)).toBe('invalid_filter')
  })
})
