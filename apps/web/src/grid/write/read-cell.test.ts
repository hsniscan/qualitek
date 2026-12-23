import { describe, expect, it } from 'vitest'
import type { CellOption, CellRule } from './cell-rule.ts'
import { editText } from './edit-text.ts'
import {
  readCell,
  withoutGuess,
  type CellValue,
  type ReadCell,
  type ReadContext,
} from './read-cell.ts'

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

/** The value, or `!code`, or `?text` of what the server is asked for, or a guess. */
function read(text: string, of: CellRule, more: Partial<ReadContext> = {}): unknown {
  const cell = readCell(text, of, context(more))
  if (cell.kind === 'value') return cell.value
  if (cell.kind === 'guess') return { guess: cell.suggested }
  return cell.kind === 'lookup' ? `?${cell.text}` : `!${cell.code}`
}

const NUMBER = rule('number')
const FINE = rule('number', { decimals: 3 })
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
    ['1.2500', 1.25],
    ['1,25', 1.25],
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
    ['1.250', '!ambiguous_number', 1.25],
    ['1,250', 1.25, '!ambiguous_number'],
    ['-12.345', '!ambiguous_number', -12.345],
    ['12.000', '!ambiguous_number', 12],
    ['12,000', 12, '!ambiguous_number'],
    ['120.000', '!ambiguous_number', 120],
    ['0.000', 0, 0],
    ['12.0000', 12, 12],
  ] as const)('%s could be a thousand where thousands are written so', (text, tr, en) => {
    expect(read(text, NUMBER)).toBe(tr)
    expect(read(text, NUMBER, { locale: 'en' })).toBe(en)
  })

  it.each(['1.250', '1,250', '12.345', '12,345', '-3.450', '12.000', '12,000'])(
    '%s may be a thousand in a column that keeps no three decimals, whatever the language',
    (text) => {
      for (const decimals of [0, 1, 2]) {
        for (const locale of ['tr', 'en'] as const) {
          expect(read(text, rule('number', { decimals }), { locale })).toBe('!ambiguous_number')
        }
      }
      expect(read(`${text} mm`, rule('number', { decimals: 2, unit: 'mm' }))).toBe(
        '!ambiguous_number',
      )
      expect(read(`1-${text}`, rule('range', { decimals: 2 }))).toBe('!ambiguous_number')
    },
  )

  it('is a decimal where three of them are kept', () => {
    for (const locale of ['tr', 'en'] as const) {
      expect(read('1.250', FINE, { locale })).toBe(1.25)
      expect(read('12,345', FINE, { locale })).toBe(12.345)
    }
    expect(read('12.000', FINE)).toBe('!ambiguous_number')
  })

  it.each([
    ...['abc', '1 234', '1.23.456', '1.2345,6', '1,2,3', '7,', '7.', '.', '1e5', '0x10'],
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
    ['34 cm', MM, '!other_unit'],
    ['7a', NUMBER, '!other_unit'],
    ['50 mm', INCH, '!other_unit'],
    ['DN50', INCH, '!other_unit'],
    ['7 mm', NUMBER, '!other_unit'],
    ['%10', NUMBER, '!other_unit'],
    ['3/', MM, '!wrong_type'],
    ['5 MW', rule('number', { unit: 'MW' }), 5],
    ['5 mW', rule('number', { unit: 'MW' }), '!other_unit'],
    ['5 MW', rule('number', { unit: 'mW' }), '!other_unit'],
    ['5 MPA', rule('number', { unit: 'MPa' }), 5],
    ['5 KG', rule('number', { unit: 'kg' }), 5],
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
    ['1/16', '!fraction_does_not_fit'],
    ['1/3', '!fraction_does_not_fit'],
    // One and a half, or five and a half?
    ['11/2', '!improper_fraction'],
    ['4/4', '!improper_fraction'],
    ['0/0', '!wrong_type'],
    ['1/0', '!wrong_type'],
    ['1/2/3', '!wrong_type'],
  ])('%s of an inch', (text, value) => {
    expect(read(text, INCH)).toBe(value)
  })

  it('is never rounded, also where the column says nothing of decimals', () => {
    const inch = rule('number', { unit: 'in' })
    for (const text of ['1/3', '2/3', '1 5/6', '1/7', '1/4096']) {
      const answer = text === '1/4096' ? 0.000_244_140_625 : '!fraction_does_not_fit'
      expect(read(text, inch), text).toBe(answer)
    }
    expect(read('1/16', inch)).toBe(0.0625)
    expect(read('12345678901 1/64', inch)).toBe('!too_many_decimals')
    expect(read('0,3333333333333333', inch)).toBe('!too_many_decimals')
    expect(read('3/8', rule('number', { unit: 'in', decimals: 2 }))).toBe('!fraction_does_not_fit')
    expect(read('1/3-2/3', rule('range', { unit: 'in' }))).toBe('!fraction_does_not_fit')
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
    expect(read('7,1155', narrow)).toBe('!too_many_decimals')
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
    ['1 İLE 5', { from: 1, to: 5 }],
    ['1 ile 5 ARASI', { from: 1, to: 5 }],
    ['1 TO 5', { from: 1, to: 5 }],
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

  it.each([
    // Half a year back is further than half a year ahead: the year is the one of the rule, and it is said.
    ['20.06', '2026-12-23', '2027-06-20', true],
    ['15.01', '2026-12-23', '2027-01-15', true],
    ['30.12', '2027-01-05', '2026-12-30', undefined],
    ['24.12', '2026-12-23', '2026-12-24', true],
    ['23.12', '2026-12-23', '2026-12-23', undefined],
    ['23.12.2027', '2026-12-23', '2027-12-23', true],
  ])('%s on %s is %s; it is told when that is still to come', (text, today, value, isAhead) => {
    const cell = readCell(text, DAY, context({ today }))
    expect(cell).toEqual({ kind: 'value', value, isAhead })
  })

  it('writes no moment: it would need a zone', () => {
    expect(read('23.12.2026 14:30', rule('datetime'))).toBe('!not_supported')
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
    ['ıhlamur', 'linden'],
    ['IHLAMUR', 'linden'],
    ['ihlamur', 'linden'],
    ['pine_black', 'pine_black'],
  ])('%s is %s: the short name or the whole one', (text, id) => {
    expect(read(text, TREES)).toBe(id)
  })

  it.each([
    ['çam, k', 'pine_black'],
    ['kızıl', 'oak_red'],
    ['KIZIL', 'oak_red'],
    ['i', 'linden'],
  ])('%s only begins as %s: a guess, which is never pasted', (text, id) => {
    expect(read(text, TREES)).toEqual({ guess: id })
    const cell = readCell(text, TREES, context())
    expect(withoutGuess(cell)).toEqual({ kind: 'refused', code: 'unknown_option' })
    // What the cell has makes it no surer.
    expect(read(text, TREES, { now: id })).toEqual({ guess: id })
  })

  it('leaves alone what is no guess', () => {
    for (const text of ['pine', 'Söğüt', '']) {
      const cell = readCell(text, TREES, context())
      expect(withoutGuess(cell)).toBe(cell)
    }
  })

  it('cannot be written as a value unless somebody says so', () => {
    const write = (cell: ReadCell): CellValue | null => {
      if (cell.kind === 'lookup' || cell.kind === 'refused') return null
      // @ts-expect-error a guess has no value: whoever writes one has to name it
      return cell.value as CellValue | null
    }
    expect(write(readCell('kızıl', TREES, context()))).toBeUndefined()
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
    const beeches = rule('choice', { options: renewed })
    expect(read('kayın', beeches)).toBe('y')
    expect(read('kayın', beeches, { now: 'x' })).toBe('x')
    expect(read('kayın', beeches, { now: 'y' })).toBe('y')
    expect(read('kayın', { ...beeches, many: true }, { now: ['x'] })).toEqual(['x'])
    const twins = rule('choice', { options: [option('a1', 'Kayın'), option('a2', 'Kayın')] })
    expect(read('kayın', twins, { now: 'a2' })).toBe('a2')
  })

  it('reads several, also where one has a comma in its name', () => {
    const several = { ...TREES, many: true }
    expect(read('çam; ma', several)).toEqual(['pine', 'oak'])
    expect(read('ihlamur\nma', several)).toEqual(['linden', 'oak'])
    expect(read('Çam, kara', several)).toEqual(['pine_black'])
    expect(read('Çam, kara; ma', several)).toEqual(['pine_black', 'oak'])
    expect(read('ma, ma', several)).toBe('!duplicate')
    expect(read('ma, söğüt', several)).toBe('!unknown_option')
    expect(read('ma; kız', several)).toEqual({ guess: ['oak', 'oak_red'] })
    expect(read('ma; meşe ağacı', several)).toBe('!duplicate')
    // Two that are there are not the beginning of one that has both in its name.
    const layers = [option('all', 'Kök, dolgu, kapak'), option('r', 'Kök'), option('f', 'Dolgu')]
    const passes = rule('choice', { many: true, options: layers })
    expect(read('Kök, dolgu', passes)).toEqual(['r', 'f'])
    expect(read('Kök, dolgu, kapak', passes)).toEqual(['all'])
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
      expect(read(`${sign}7,11${sign} mm${sign}`, MM)).toBe(7.11)
      expect(read(`23.12.${sign}2026`, DAY)).toBe('2026-12-23')
      expect(read(`K-${sign}014`, rule('link'))).toBe('?K-014')
      expect(read(`e${sign}vet`, rule('boolean'))).toBe(true)
      expect(read(sign, NUMBER)).toBeNull()
    },
  )

  it.each([...HIDDEN, '\u001e', '\u2800', '\u3164'])(
    'inside a number it is refused: it may have stood for something',
    (sign) => {
      for (const text of [`1${sign}5`, `7,${sign}11`, `1${sign} 1/2`]) {
        expect(read(text, INCH), text).toBe('!invisible_character')
      }
      expect(read(`1-1${sign}5`, rule('range'))).toBe('!invisible_character')
      expect(read(`1${sign}5.12.2026`, DAY)).toBe('!invisible_character')
      expect(read(`23${sign}12${sign}2026`, DAY)).toBe('!invisible_character')
    },
  )

  it.each(HIDDEN)(
    'in a text it goes from the ends; inside it is refused, as on the server',
    (sign) => {
      expect(read(`W${sign}01`, rule('text'))).toBe('!invisible_character')
      expect(read(`${sign}W 01${sign} ${sign}`, rule('text', { inKey: true }))).toBe('W 01')
      expect(read(sign, rule('text'))).toBeNull()
      expect(read(sign, rule('text', { required: true }))).toBe('!required')
    },
  )

  it('leaves an emoji at the end of a text whole', () => {
    expect(read('Dikkat ⚠\ufe0f', rule('text'))).toBe('Dikkat ⚠\ufe0f')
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

  it('separators alone choose nothing, and empty no cell without a word', () => {
    const several = rule('choice', { many: true, options: [option('a', 'A')] })
    expect(read(';', several)).toBe('!dash_is_not_empty')
    expect(read(' , , ', several)).toBe('!dash_is_not_empty')
    expect(read(';', { ...several, required: true })).toBe('!required')
  })

  it.each(TYPES.slice(2))('a dash does not empty a %s without a word', (type) => {
    for (const text of ['-', '\u2013', '--', ' \u2014 ']) {
      expect(read(text, rule(type))).toBe('!dash_is_not_empty')
    }
  })

  it('a dash that is an option is that option', () => {
    expect(read('-', rule('choice', { options: [option('none', '\u2013')] }))).toBe('none')
    const begins = rule('choice', { options: [option('none', '- yok')] })
    expect(read('-', begins)).toBe('!dash_is_not_empty')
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
    [1.375, NUMBER],
    [1.375, INCH],
    [0.0625, rule('number', { unit: 'in' })],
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
