import { describe, expect, it } from 'vitest'
import type { CellOption, CellRule } from './cell-rule.ts'
import { editText } from './edit-text.ts'
import { readCell, type CellValue, type ReadContext } from './read-cell.ts'

// Made-up columns of a made-up list of trees: the reader knows none of them.

const TODAY = '2026-12-23'
const context = (more: Partial<ReadContext> = {}): ReadContext => ({
  locale: 'tr',
  today: TODAY,
  ...more,
})
const rule = (type: string, more: Partial<CellRule> = {}): CellRule => ({
  type,
  required: false,
  ...more,
})
const option = (id: string, tr: string, en = tr, active = true): CellOption => ({
  id,
  label: { tr, en },
  active,
})

/** The value, or `!code`, or `?text` of what the server is asked for. */
function read(text: string, of: CellRule, more: Partial<ReadContext> = {}): unknown {
  const cell = readCell(text, of, context(more))
  if (cell.kind === 'value') return cell.value
  return cell.kind === 'lookup' ? `?${cell.text}` : `!${cell.code}`
}

const NUMBER = rule('number')
const MM = rule('number', { unit: 'mm' })
const INCH = rule('number', { unit: 'in', decimals: 3 })
const PERCENT = rule('number', { unit: '%' })
const DAY = rule('date')

describe('numbers', () => {
  it.each([
    ['7', 7],
    ['0', 0],
    ['007', 7],
    ['7,11', 7.11],
    ['7.11', 7.11],
    [',5', 0.5],
    ['.5', 0.5],
    ['-3,5', -3.5],
    ['\u22123.5', -3.5],
    // One sign is the decimal one, however many digits follow (decision 0024, section 2).
    ['1.250', 1.25],
    ['1,250', 1.25],
    ['0.250', 0.25],
    ['1.234,5', 1234.5],
    ['1,234.5', 1234.5],
    ['1.234.567', 1_234_567],
    ['1,234,567', 1_234_567],
    ['12.345.678,25', 12_345_678.25],
  ])('%s is the same number in both languages', (text, value) => {
    expect(read(text, NUMBER)).toBe(value)
    expect(read(text, NUMBER, { locale: 'en' })).toBe(value)
  })

  it.each([
    ['12.000', '!ambiguous_number', 12],
    ['12,000', 12, '!ambiguous_number'],
    ['120.000', '!ambiguous_number', 120],
    ['0.000', 0, 0],
    ['12.0000', 12, 12],
  ] as const)('%s could be a thousand where thousands are written so', (text, tr, en) => {
    expect(read(text, NUMBER)).toBe(tr)
    expect(read(text, NUMBER, { locale: 'en' })).toBe(en)
  })

  it.each([
    ...['abc', '7a', '1 234', '1.23.456', '1.2345,6', '1,2,3', '7,', '7.', '.', '1e5', '0x10'],
    ...['+', '5-3', '--5', '1.234,567.8', '01.234.567', 'NaN', 'Infinity', '٣'],
  ])('%s is none', (text) => {
    expect(read(text, NUMBER)).toBe('!wrong_type')
  })

  it.each([
    ['%10', PERCENT, 10],
    ['10%', PERCENT, 10],
    ['10 %', PERCENT, 10],
    ['-%2,5', PERCENT, -2.5],
    ['6 in', INCH, 6],
    ['6"', INCH, 6],
    ['6\u2033', INCH, 6],
    ["6''", INCH, 6],
    ['6 inç', INCH, 6],
    ['6 İNÇ', INCH, 6],
    ['7,11 mm', MM, 7.11],
    ['7,11MM', MM, 7.11],
    ['7 cm', MM, '!wrong_type'],
    ['7 mm', NUMBER, '!wrong_type'],
    ['%10', NUMBER, '!wrong_type'],
  ])('%s: the unit of the column may stand with it, another may not', (text, of, value) => {
    expect(read(text, of)).toBe(value)
  })

  it.each([
    ['3/4', 0.75],
    ['3/4"', 0.75],
    ['1 1/2', 1.5],
    ['1-1/2', 1.5],
    ['1 - 1/2 in', 1.5],
    ['3/8', 0.375],
    ['1/8', 0.125],
    ['2 3/8', 2.375],
    ['½', 0.5],
    ['1½', 1.5],
    ['2 ⅜', 2.375],
    // Nothing is rounded: three decimals do not hold it.
    ['1/16', '!too_many_decimals'],
    ['1/3', '!too_many_decimals'],
    // One and a half, or five and a half?
    ['11/2', '!wrong_type'],
    ['4/4', '!wrong_type'],
    ['0/0', '!wrong_type'],
    ['1/0', '!wrong_type'],
    ['1/2/3', '!wrong_type'],
  ])('%s of an inch', (text, value) => {
    expect(read(text, INCH)).toBe(value)
  })

  it('knows fractions only where inches are written', () => {
    expect(read('3/4', MM)).toBe('!wrong_type')
    expect(read('3/4', NUMBER)).toBe('!wrong_type')
  })

  it('is held to the limits of the column', () => {
    const narrow = rule('number', { min: 0, max: 100, decimals: 2 })
    expect(read('100', narrow)).toBe(100)
    expect(read('100,01', narrow)).toBe('!too_large')
    expect(read('-1', narrow)).toBe('!too_small')
    expect(read('7,115', narrow)).toBe('!too_many_decimals')
    // Zeros at the end are no decimals.
    expect(read('7,1100', narrow)).toBe(7.11)
    expect(read('9999999999999999', NUMBER)).toBe('!too_large')
    // Digits that a number cannot keep would be lost without a word.
    expect(read('0,12345678901234567', NUMBER)).toBe('!too_many_decimals')
  })

  it.each([
    ['1-5', { from: 1, to: 5 }],
    ['1 \u2013 5', { from: 1, to: 5 }],
    ['1 ile 5', { from: 1, to: 5 }],
    ['1 ile 2,5 arası', { from: 1, to: 2.5 }],
    ['1 to 2.5', { from: 1, to: 2.5 }],
    ['-5--1', { from: -5, to: -1 }],
    ['5-1', '!too_small'],
    ['5', '!wrong_type'],
    ['1-', '!wrong_type'],
    ['a-b', '!wrong_type'],
  ])('%s as a range', (text, value) => {
    expect(read(text, rule('range'))).toEqual(value)
  })
})

describe('days', () => {
  it.each([
    ['23.12.2026', '2026-12-23'],
    ['3.1.2026', '2026-01-03'],
    ['23/12/2026', '2026-12-23'],
    ['23-12-2026', '2026-12-23'],
    ['23 12 2026', '2026-12-23'],
    ['23.12.26', '2026-12-23'],
    ['23/12/26', '2026-12-23'],
    ['01.02.46', '2046-02-01'],
    ['01.02.47', '1947-02-01'],
    ['01.02.99', '1999-02-01'],
    ['23122026', '2026-12-23'],
    ['20122026', '2026-12-20'],
    ['20261223', '2026-12-23'],
    ['2026-12-23', '2026-12-23'],
    ['2026/12/23', '2026-12-23'],
    // As a worksheet and the table itself write it.
    ['2026-12-23 00:00:00', '2026-12-23'],
    ['23.12.2026 00:00', '2026-12-23'],
    ['23 Dec 2026', '2026-12-23'],
    ['23-Dec-26', '2026-12-23'],
    ['23.Ara.26', '2026-12-23'],
    ['23 Aralık 2026', '2026-12-23'],
    ['5 AĞUSTOS 2026', '2026-08-05'],
    ['5 agustos 2026', '2026-08-05'],
    ['5 ŞUB 2026', '2026-02-05'],
    ['29.02.2028', '2028-02-29'],
  ])('%s is %s in both languages', (text, day) => {
    expect(read(text, DAY)).toBe(day)
    expect(read(text, DAY, { locale: 'en' })).toBe(day)
  })

  it.each([
    ['31.11.2026', 'no such day'],
    ['29.02.2026', 'no leap year'],
    ['12/23/2026', 'the month does not come first'],
    ['00.12.2026', 'day 0'],
    ['23.13', 'month 13'],
    ['23.12-2026', 'two signs'],
    ['23.12.2026 14:30', 'a time'],
    ['23.12.226', 'three digits'],
    ['1.1.1899', 'before the years that are kept'],
    ['1.1.2201', 'after them'],
    ['46379', 'the number of a day in a worksheet'],
    ['23 Marx 2026', 'no month'],
    ['bugün', 'a word'],
    ['2312', 'four digits'],
  ])('%s is none: %s', (text) => {
    expect(read(text, DAY)).toBe('!invalid_date')
  })

  it.each([
    ['23.12', '2026-12-23', '2026-12-23'],
    ['5.12', '2026-12-23', '2026-12-05'],
    ['5.12.', '2026-12-23', '2026-12-05'],
    ['15.01', '2026-12-23', '2027-01-15'],
    ['30.12', '2027-01-05', '2026-12-30'],
    ['30 Ara', '2027-01-05', '2026-12-30'],
    ['01.07', '2026-01-01', '2026-07-01'],
    ['29.02', '2025-12-23', '!invalid_date'],
    ['29.02', '2027-12-23', '2028-02-29'],
    ['31.11', '2026-12-23', '!invalid_date'],
  ])('%s without its year, on %s, is the nearest: %s', (text, today, day) => {
    expect(read(text, DAY, { today })).toBe(day)
  })
})

describe('options', () => {
  const TREES = rule('choice', {
    options: [
      option('oak', 'Meşe ağacı (MA)', 'Oak tree (OT)'),
      option('oak_red', 'Kızıl meşe (MAK)', 'Red oak (ROT)'),
      option('pine', 'Çam', 'Pine'),
      option('pine_black', 'Çam, kara', 'Pine, black'),
      option('linden', 'Ihlamur', 'Linden'),
      option('elm', 'Karaağaç', 'Elm', false),
    ],
  })

  it.each([
    ['Meşe ağacı (MA)', 'oak'],
    ['meşe ağacı', 'oak'],
    ['ma', 'oak'],
    ['MAK', 'oak_red'],
    ['OT', 'oak'],
    ['çam', 'pine'],
    ['ÇAM', 'pine'],
    ['pine', 'pine'],
    ['çam, k', 'pine_black'],
    ['kızıl', 'oak_red'],
    ['KIZIL', 'oak_red'],
    ['ıhlamur', 'linden'],
    ['IHLAMUR', 'linden'],
    ['ihlamur', 'linden'],
    ['pine_black', 'pine_black'],
  ])('%s is %s: the short name, the whole one, or how it begins', (text, id) => {
    expect(read(text, TREES)).toBe(id)
  })

  it('chooses none where two fit', () => {
    expect(read('m', TREES)).toBe('!ambiguous_option')
    const twins = rule('choice', { options: [option('a1', 'Kayın'), option('a2', 'KAYIN')] })
    expect(read('kayın', twins)).toBe('!ambiguous_option')
  })

  it('does not know what is only inside a name, or not there', () => {
    expect(read('ağacı', TREES)).toBe('!unknown_option')
    expect(read('Söğüt', TREES)).toBe('!unknown_option')
  })

  it('refuses one that is out of use, and keeps it where it already is', () => {
    expect(read('Karaağaç', TREES)).toBe('!inactive_option')
    expect(read('kara', TREES)).toBe('!unknown_option')
    expect(read('Karaağaç', TREES, { now: 'elm' })).toBe('elm')
    const renewed = [option('x', 'Kayın', 'Kayın', false), option('y', 'Kayın')]
    expect(read('kayın', rule('choice', { options: renewed }))).toBe('y')
  })

  it('reads several, also where one has a comma in its name', () => {
    const several = { ...TREES, many: true }
    expect(read('çam; ma', several)).toEqual(['pine', 'oak'])
    expect(read('ihlamur\nma', several)).toEqual(['linden', 'oak'])
    expect(read('Çam, kara', several)).toEqual(['pine_black'])
    expect(read('Çam, kara; ma', several)).toEqual(['pine_black', 'oak'])
    expect(read('ma, ma', several)).toBe('!duplicate')
    expect(read('ma, söğüt', several)).toBe('!unknown_option')
  })

  it.each([
    ['evet', true],
    ['EVET', true],
    ['e', true],
    ['Yes', true],
    ['1', true],
    ['hayır', false],
    ['HAYIR', false],
    ['h', false],
    ['no', false],
    ['0', false],
    ['belki', '!wrong_type'],
  ])('%s as yes or no', (text, value) => {
    expect(read(text, rule('boolean'))).toBe(value)
  })
})

describe('texts, and what the server is asked for', () => {
  it('leaves a text as it is, but for the space around it', () => {
    expect(read(' W 01\r\n', rule('text'))).toBe('W 01')
    expect(read('a  b', rule('text', { inKey: true }))).toBe('a b')
    expect(read('a\nb', rule('long_text'))).toBe('a\nb')
    expect(read('a\nb', rule('text'))).toBe('!invisible_character')
    expect(read('-', rule('text'))).toBe('-')
    expect(read('x'.repeat(501), rule('text'))).toBe('!too_long')
    expect(read('abc', rule('text', { max: 2 }))).toBe('!too_long')
    expect(read('ab-1', rule('text', { pattern: '^[A-Z]+-\\d+$' }))).toBe('!pattern')
    // The server says so of the whole table; here it must not refuse every text.
    expect(read('ab', rule('text', { pattern: '(' }))).toBe('ab')
  })

  it.each(['link', 'party', 'user'])('asks for a %s by the text as it was typed', (type) => {
    expect(read(' K-014 ', rule(type))).toBe('?K-014')
    expect(read('WPS-001  /  Deneme', rule(type))).toBe('?WPS-001 / Deneme')
    expect(read('a\nb', rule(type))).toBe('!link_not_found')
    expect(read('x'.repeat(3000), rule(type))).toBe('!too_long')
  })

  it.each([
    ['file', '!not_supported'],
    ['photo', '!not_supported'],
    ['table', '!not_supported'],
    ['computed', '!field_read_only'],
    ['sequence', '!field_read_only'],
    ['state', '!field_read_only'],
    ['something new', '!field_read_only'],
  ])('writes nothing into a %s', (type, answer) => {
    expect(read('x', rule(type))).toBe(answer)
  })
})

describe('what is pasted along', () => {
  const HIDDEN = ['\u200b', '\ufeff', '\u200e', '\u00ad', '\u2060', '\u0000']

  it.each(HIDDEN)(
    'what nobody sees does not spoil a number, a day, an option or a name',
    (sign) => {
      expect(read(`${sign}7,${sign}11${sign}`, NUMBER)).toBe(7.11)
      expect(read(`23.12.${sign}2026`, DAY)).toBe('2026-12-23')
      expect(read(`K-${sign}014`, rule('link'))).toBe('?K-014')
      expect(read(`e${sign}vet`, rule('boolean'))).toBe(true)
      expect(read(sign, NUMBER)).toBeNull()
    },
  )

  it.each(HIDDEN)('in a text it is refused as the server does: there it would stay', (sign) => {
    expect(read(`W${sign}01`, rule('text'))).toBe('!invisible_character')
  })

  it('takes every kind of space for one', () => {
    expect(read('\u00a07,11\u202fmm\t', MM)).toBe(7.11)
    expect(read('1\u00a01/2', INCH)).toBe(1.5)
  })
})

describe('nothing', () => {
  const TYPES = [
    ...['text', 'long_text', 'number', 'date', 'boolean', 'choice', 'range', 'link', 'party'],
  ]

  it.each(TYPES)('empties a %s, unless it is required', (type) => {
    for (const text of ['', '  ', '\u00a0', '\n']) {
      expect(read(text, rule(type))).toBeNull()
      expect(read(text, rule(type, { required: true }))).toBe('!required')
    }
  })

  it('separators alone choose nothing, and do not empty a required cell', () => {
    const several = rule('choice', { many: true, options: [option('a', 'A')] })
    expect(read(';', several)).toBeNull()
    expect(read(';', { ...several, required: true })).toBe('!required')
  })

  it.each(TYPES.slice(2))('a dash does not empty a %s without a word', (type) => {
    for (const text of ['-', '\u2013', '--', ' \u2014 ']) {
      expect(read(text, rule(type))).toBe('!dash_is_not_empty')
    }
  })

  it('a dash that is an option is that option', () => {
    expect(read('-', rule('choice', { options: [option('none', '\u2013')] }))).toBe('none')
  })
})

describe('a cell that is opened and left as it was', () => {
  const COLOURS = rule('choice', {
    options: [option('red', 'Kırmızı', 'Red'), option('blue', 'Mavi', 'Blue')],
  })
  const CASES: readonly (readonly [CellValue, CellRule])[] = [
    [12_000, NUMBER],
    [1_234_567.25, NUMBER],
    [-0.5, NUMBER],
    [0.000_000_1, NUMBER],
    [0.75, INCH],
    [10, PERCENT],
    ['2026-01-09', DAY],
    [true, rule('boolean')],
    [false, rule('boolean')],
    ['red', COLOURS],
    [['blue', 'red'], { ...COLOURS, many: true }],
    [{ from: -2, to: 1200.5 }, rule('range')],
    ['a, b', rule('text')],
  ]

  it.each(CASES)('%j has the same value', (value, of) => {
    for (const locale of ['tr', 'en'] as const) {
      expect(read(editText(value, of, locale), of, { locale }), locale).toEqual(value)
    }
  })

  it('and an empty one stays empty', () => {
    expect(editText(null, NUMBER, 'tr')).toBe('')
  })
})
