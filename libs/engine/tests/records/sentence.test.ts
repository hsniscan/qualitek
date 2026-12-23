// What a record says in one sentence (decision 0023 §3), in both languages. The words are those of the definition; here
// are only the numbers, the lists and what is left out.
import { describe, expect, it } from 'vitest'
import { validateDefinition } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { compileSentence, sentenceOf } from '../../src/index.ts'
import { change, DEFINITION } from '../support.ts'
import { f } from './made-up.ts'

const both = (tr: string, en: string): object => ({ tr, en })
const option = (id: string, order: number, label: object, short?: object): object => ({
  ...{ id, order, label },
  ...(short === undefined ? {} : { short }),
})
const item = (id: string, order: number, name: string): object =>
  option(id, order, both(`${name} yöntemi`, `${name} method`), both(name, name))

const LISTS = {
  shapes: [
    option('groove', 2, both('Oluk', 'Groove'), both('GW', 'GW')),
    option('butt', 1, both('Alın', 'Butt'), both('BW', 'BW')),
    option('fillet', 3, both('Köşe', 'Fillet'), both('FW', 'FW')),
    option('long_name', 4, both('Uzun adlı', 'Long one')),
  ],
  ways: [item('second', 2, 'MT/PT'), item('first', 1, 'RT')],
}
const TARIFF = {
  ...{ label: both('x', 'x'), module: 'jobs', key: ['tariff_no'] },
  fields: {
    tariff_no: f('text', { required: true }),
    shapes: f('choice', { options: 'shapes', many: true }),
    main_shape: f('choice', { options: 'shapes' }),
    ...{ size_min: f('number', { unit: 'in' }), size_max: f('number', { unit: 'in' }) },
    wall: f('number', { unit: 'mm' }),
    looked: f('number', { unit: '%' }),
    remark: f('text'),
  },
  field_groups: {
    rates: {
      ...{ label: both('x', 'x'), repeat_over: 'ways' },
      fields: { percent: f('number', { unit: '%' }) },
    },
  },
}
const READS_AS = {
  parts: [
    {
      texts: [both('{shapes} kaynaklarında', '{shapes} welds')],
      empty: both('Bütün kaynaklarda', 'All welds'),
    },
    {
      texts: [
        both('{size_min} ile {size_max} inç arasında', '{size_min} to {size_max} inch'),
        both('{size_min} inç ve üstünde', '{size_min} inch and over'),
        both('{size_max} inç ve altında', '{size_max} inch and under'),
      ],
    },
    { texts: [both('{wall} mm ve üstünde', '{wall} mm and over')] },
    { texts: [both('ana tip {main_shape}', 'main type {main_shape}')] },
    { texts: [both('"{remark}"', '"{remark}"')] },
  ],
  values: [
    { texts: [both('VT %{looked}', 'VT {looked}%')] },
    { group: 'rates', texts: [both('{item} %{percent}', '{item} {percent}%')] },
  ],
}
const list = (id: keyof typeof LISTS): FixtureOp => ({
  at: ['option_lists', id],
  set: { module: 'jobs', label: both('x', 'x'), items: LISTS[id] },
})
const FORM = {
  ...{ type: 'form', module: 'jobs', label: both('x', 'x'), record_type: 'tariff' },
  sections: [{ fields: ['shapes'] }],
}
const BASE: JsonObject = change(
  DEFINITION,
  ...[list('shapes'), list('ways')],
  { at: ['record_types', 'tariff'], set: TARIFF },
  { at: ['views', 'tariff_form'], set: { ...FORM, reads_as: READS_AS } },
  { at: ['views', 'silent_form'], set: FORM },
)
const SENTENCE = compileSentence(BASE, 'tariff_form')

const seesAll = (): boolean => true
function said(values: object, lang = 'tr', sees: (path: string) => boolean = seesAll): string {
  if (SENTENCE === null) throw new Error('the form says a sentence')
  return sentenceOf(SENTENCE, values as JsonObject, { lang, sees }) ?? 'nothing'
}

describe('the definition of these tests', () => {
  it('is one the validator lets through', () => {
    expect(validateDefinition(BASE)).toEqual([])
  })
})

describe('the sentence', () => {
  const RULE = { shapes: ['butt', 'groove'], size_min: 2, rates: { first: { percent: 10 } } }

  it('says what is filled in, in the language that is asked for', () => {
    expect(said(RULE)).toBe('BW ve GW kaynaklarında, 2 inç ve üstünde: RT %10')
    expect(said(RULE, 'en')).toBe('BW and GW welds, 2 inch and over: RT 10%')
  })

  it.each<[string, object, string, string]>([
    ['nothing', {}, 'Bütün kaynaklarda', 'All welds'],
    ['empty values', { shapes: [], remark: '', size_min: null }, 'Bütün kaynaklarda', 'All welds'],
    ['one choice', { shapes: ['fillet'] }, 'FW kaynaklarında', 'FW welds'],
    [
      'three, in the order of their list',
      { shapes: ['fillet', 'groove', 'butt'] },
      ...(['BW, GW ve FW kaynaklarında', 'BW, GW, and FW welds'] as const),
    ],
    [
      'one without a short name',
      { shapes: ['long_name'] },
      'Uzun adlı kaynaklarında',
      'Long one welds',
    ],
    [
      'both ends of a range',
      { size_min: 2, size_max: 6 },
      ...(['Bütün kaynaklarda, 2 ile 6 inç arasında', 'All welds, 2 to 6 inch'] as const),
    ],
    [
      'only the upper end',
      { size_max: 6 },
      ...(['Bütün kaynaklarda, 6 inç ve altında', 'All welds, 6 inch and under'] as const),
    ],
    [
      'a single choice and a text',
      { main_shape: 'butt', remark: 'eski' },
      ...(['Bütün kaynaklarda, ana tip BW, "eski"', 'All welds, main type BW, "eski"'] as const),
    ],
    [
      'the values, the items of a group in their order',
      { looked: 100, rates: { second: { percent: 0 }, first: { percent: 12.5 } } },
      ...([
        'Bütün kaynaklarda: VT %100, RT %12,5, MT/PT %0',
        'All welds: VT 100%, RT 12.5%, MT/PT 0%',
      ] as const),
    ],
  ])('of %s', (_name, values, tr, en) => {
    expect([said(values), said(values, 'en')]).toEqual([tr, en])
  })

  it.each<[number, string, string]>([
    [2, '2', '2'],
    [0.75, '3/4', '3/4'],
    [1.5, '1 1/2', '1 1/2'],
    [0.5, '1/2', '1/2'],
    [0.0625, '1/16', '1/16'],
    [0.03125, '0,03125', '0.03125'],
    [2.375, '2 3/8', '2 3/8'],
    // no fraction of an inch that anybody writes
    [0.38, '0,38', '0.38'],
    [1200, '1200', '1200'],
    [0, '0', '0'],
    [-0.5, '-0,5', '-0.5'],
  ])('writes %s inch as it is said', (value, tr, en) => {
    expect(said({ size_min: value })).toBe(`Bütün kaynaklarda, ${tr} inç ve üstünde`)
    expect(said({ size_min: value }, 'en')).toBe(`All welds, ${en} inch and over`)
  })

  it('writes fractions of an inch only', () => {
    expect(said({ wall: 12.5 })).toBe('Bütün kaynaklarda, 12,5 mm ve üstünde')
    expect(said({ wall: 0.75 }, 'en')).toBe('All welds, 0.75 mm and over')
  })

  // left out, each of these would read as a rule for more than it is for
  it.each<[string, object]>([
    ['an option the list no longer has', { shapes: ['gone'] }],
    ['one of two options the list no longer has', { shapes: ['butt', 'gone'] }],
    ['a single one', { main_shape: 'gone' }],
    ['one option where several belong', { shapes: 'butt' }],
    ['several where one belongs', { main_shape: ['butt'] }],
    ['a number that is still text', { size_min: '2' }],
    ['no number', { wall: Number.NaN }],
    ['a number without end', { size_min: Infinity }],
    ['a number where text belongs', { remark: 7 }],
    ['a rate that is still text', { rates: { first: { percent: '10' } } }],
    ['the rate of an item the list no longer has', { rates: { gone: { percent: 1 } } }],
    ['an item that holds no fields', { rates: { first: 5 } }],
    ['a group that holds no items', { rates: 5 }],
  ])('is not said at all with %s', (_name, values) => {
    expect(said({ looked: 100, ...values })).toBe('nothing')
  })

  it('is said beside what is empty', () => {
    const empty = { shapes: null, rates: { first: {}, second: { percent: null }, gone: {} } }
    expect(said({ ...empty, looked: 100 })).toBe('Bütün kaynaklarda: VT %100')
    expect(said({ looked: 100, rates: { first: null }, tariff_no: 'x' })).toBe(
      'Bütün kaynaklarda: VT %100',
    )
  })

  it('is not said with a value no text is there for, should a definition have come through', () => {
    const texts = ['views', 'tariff_form', 'reads_as', 'parts', '1', 'texts']
    const without = (set: readonly object[]): string | null => {
      const broken = compileSentence(change(BASE, { at: texts, set }), 'tariff_form')
      if (broken === null) throw new Error('the form says a sentence')
      const both = { size_min: 2, size_max: 6 } as JsonObject
      return sentenceOf(broken, both, { lang: 'en', sees: seesAll })
    }
    const [, from, to] = READS_AS.parts[1]?.texts ?? []
    expect(without([from ?? {}, to ?? {}])).toBeNull()
    expect(without(READS_AS.parts[1]?.texts ?? [])).toBe('All welds, 2 to 6 inch')
  })

  it('takes what somebody typed as text only', () => {
    const typed = 'a {wall} $& {remark}'
    expect(said({ wall: 3, remark: typed }, 'en')).toBe(`All welds, 3 mm and over, "${typed}"`)
  })

  it('is not said at all to somebody who does not see one of its fields', () => {
    const without = (hidden: string) => (path: string) => path !== hidden
    // "All welds" would be wrong, and the gap would tell of the field
    for (const hidden of ['shapes', 'size_max', 'looked', 'rates.percent'])
      expect(said(RULE, 'tr', without(hidden)), hidden).toBe('nothing')
    expect(said(RULE, 'tr', without('tariff_no'))).not.toBe('nothing')
  })

  it('in a language the definition does not have is said in its first one', () => {
    expect(said({ shapes: ['butt'], size_min: 1.5 }, 'de')).toBe(
      'BW kaynaklarında, 1 1/2 inç ve üstünde',
    )
  })

  it('does not mind a language the project does not have', () => {
    const texts = ['views', 'tariff_form', 'reads_as', 'parts', '0', 'texts']
    const german = { de: '{main_shape}', ...both('{shapes} kaynaklarında', '{shapes} welds') }
    const more = change(BASE, { at: texts, set: [german] })
    expect(validateDefinition(more)).toEqual([])
    const sentence = compileSentence(more, 'tariff_form')
    if (sentence === null) throw new Error('the form says a sentence')
    const say = (lang: string): string | null =>
      sentenceOf(sentence, { shapes: ['butt'] }, { lang, sees: seesAll })
    expect([say('tr'), say('de')]).toEqual(['BW kaynaklarında', 'BW kaynaklarında'])
  })

  it('is there only for a form that has one', () => {
    for (const view of ['silent_form', 'no_such_form', 'constructor'])
      expect(compileSentence(BASE, view), view).toBeNull()
  })

  it('is the same however the keys of a stored definition are ordered, and cannot be changed', () => {
    const turned = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(turned)
      if (typeof value !== 'object' || value === null) return value
      return Object.fromEntries(
        Object.entries(value)
          .reverse()
          .map(([key, inner]) => [key, turned(inner)]),
      )
    }
    expect(compileSentence(turned(BASE) as JsonObject, 'tariff_form')).toEqual(SENTENCE)
    expect(Object.isFrozen(SENTENCE)).toBe(true)
  })
})
