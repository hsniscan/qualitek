import { FIELD_CODES } from '@qualitek/engine/records'
import { describe, expect, it } from 'vitest'
import { READER_CODES, type CellRule } from './cell-rule.ts'
import { writeEn, writeMessages, writeTr } from './messages-write.ts'
import {
  refusalText,
  WRITE_CODES,
  type Refusal,
  type RefusalCode,
  type RefusalContext,
} from './refusal-text.ts'

const CODES: readonly RefusalCode[] = [...FIELD_CODES, ...READER_CODES, ...WRITE_CODES]
const NUMBER: CellRule = { type: 'number', required: false, min: 0, max: 100, decimals: 2 }
const INCH: CellRule = { ...NUMBER, unit: 'in' }
const say = (code: RefusalCode, rule: CellRule, more: Partial<RefusalContext> = {}): Refusal =>
  refusalText(code, { locale: 'tr', rule, target: 'Bahçıvan', ...more })

describe('the texts', () => {
  const placeholders = (text: string): readonly string[] => (text.match(/\{\w+\}/g) ?? []).sort()

  it('are there in both languages, with the same places to fill', () => {
    expect(Object.keys(writeEn)).toEqual(Object.keys(writeTr))
    for (const [key, text] of Object.entries(writeTr)) {
      expect(placeholders(writeEn[key as keyof typeof writeTr]), key).toEqual(placeholders(text))
    }
  })

  // As in messages.test.ts: a party is not a customer, and nobody is told of the insides of the program.
  it('use the words of the other pages', () => {
    for (const text of [...Object.values(writeMessages.tr), ...Object.values(writeMessages.en)]) {
      expect(text, text).not.toMatch(/firma|company|şifre|bayt|byte|null|requestId|\u2014/iu)
      expect(text.trim(), text).toBe(text)
    }
  })
})

describe('every code', () => {
  it('has a sentence for every kind of column, with nothing left to fill', () => {
    const types = ['text', 'number', 'range', 'date', 'boolean', 'choice', 'link', 'party', 'user']
    const rules = types.flatMap((type) => [
      { type, required: true },
      { ...NUMBER, type },
    ])
    for (const locale of ['tr', 'en'] as const) {
      for (const code of CODES) {
        for (const rule of rules) {
          const { text, example } = say(code, rule, { locale })
          expect(`${text} ${example ?? ''}`, `${code} ${rule.type}`).not.toMatch(
            /[{}]|undefined|NaN/,
          )
          expect(text, `${code} ${rule.type}`).toMatch(/\.$/)
        }
      }
    }
  })

  it.each([
    ['too_small', 'Sayı en az 0 olmalı.'],
    ['too_large', 'Sayı en çok 100 olmalı.'],
    ['too_many_decimals', 'Virgülden sonra en çok 2 basamak yazılabilir.'],
    ['link_not_found', 'Bahçıvan: bu numarada kayıt yok ya da size açık değil.'],
  ] as const)('%s says what would do: %s', (code, text) => {
    expect(say(code, NUMBER).text).toBe(text)
  })

  it('of a column the table has not, it begins like any sentence', () => {
    const { text } = refusalText('link_not_found', { locale: 'tr', rule: NUMBER, target: '' })
    expect(text).toBe('Bu numarada kayıt yok ya da size açık değil.')
  })

  it.each([
    [
      'improper_fraction',
      INCH,
      'Kesrin üstteki sayısı alttakinden küçük olmalı. Tam sayıyı ayrı yazın, arada boşluk bırakın.',
    ],
    [
      'fraction_does_not_fit',
      INCH,
      'Bu kesir virgülden sonra 2 basamağa tam sığmıyor. Yuvarlanmış halini ondalık yazın.',
    ],
    [
      'fraction_does_not_fit',
      { type: 'number', required: false, unit: 'in' },
      'Bu kesir ondalık sayıya tam çevrilemiyor. Yuvarlanmış halini ondalık yazın.',
    ],
    ['fraction_does_not_fit', { ...INCH, decimals: 0 }, 'Tam sayı yazın.'],
    ['other_unit', { ...NUMBER, unit: 'mm' }, 'Bu sütunun birimi: mm. Sayıyı bu birimle yazın.'],
    ['other_unit', NUMBER, 'Bu sütunda birim yok. Yalnız sayı yazın.'],
    [
      'unknown_option',
      { type: 'choice', required: false },
      'Listede böyle bir seçenek yok. Listeden seçin.',
    ],
    [
      'pattern',
      { type: 'text', required: false },
      'Bu, sütunun istediği yazılışa uymuyor. Sütundaki öteki değerler gibi yazın.',
    ],
  ] as const)('%s says what to write instead (%j)', (code, rule, text) => {
    expect(say(code, rule).text).toBe(text)
  })

  it('has other words where there is no limit to name, and for whole numbers', () => {
    expect(say('too_large', { type: 'number', required: false }).text).toBe('Sayı çok büyük.')
    expect(say('too_many_decimals', { ...NUMBER, decimals: 0 }).text).toBe('Tam sayı yazın.')
    expect(say('too_long', { type: 'text', required: false, max: 500 }).text).toContain('500')
    // The limit of a number is no length.
    expect(say('too_long', NUMBER).text).toBe('Metin çok uzun.')
  })
})

describe('the example', () => {
  it.each([
    ['wrong_type', NUMBER, 'Örnek: 7,11', 'Example: 7.11'],
    ['wrong_type', { ...NUMBER, decimals: 0 }, 'Örnek: 12', 'Example: 12'],
    ['wrong_type', { ...NUMBER, decimals: 1 }, 'Örnek: 7,1', 'Example: 7.1'],
    [
      'wrong_type',
      { ...NUMBER, unit: 'in' },
      'Örnek: 3/4, 1 1/2 ya da 0,75',
      'Example: 3/4, 1 1/2 or 0.75',
    ],
    [
      'ambiguous_number',
      { ...NUMBER, max: 1250 },
      'Örnek: 1250 ya da 1,25',
      'Example: 1250 or 1.25',
    ],
    ['ambiguous_number', { ...NUMBER, max: 1250, decimals: 0 }, 'Örnek: 1250', 'Example: 1250'],
    // up to 100: a thousand is refused in turn
    ['ambiguous_number', NUMBER, 'Örnek: 1,25', 'Example: 1.25'],
    ['ambiguous_number', { ...NUMBER, decimals: 0 }, 'Örnek: 12', 'Example: 12'],
    ['other_unit', { ...NUMBER, unit: 'mm' }, 'Örnek: 7,11', 'Example: 7.11'],
    ['other_unit', INCH, 'Örnek: 3/4, 1 1/2 ya da 0,75', 'Example: 3/4, 1 1/2 or 0.75'],
    [
      'wrong_type',
      { ...INCH, decimals: 1 },
      'Örnek: 1/2, 1 1/2 ya da 0,5',
      'Example: 1/2, 1 1/2 or 0.5',
    ],
    ['wrong_type', { ...INCH, decimals: 0 }, 'Örnek: 12', 'Example: 12'],
    ['improper_fraction', INCH, 'Örnek: 1 1/2 ya da 1,5', 'Example: 1 1/2 or 1.5'],
    ['fraction_does_not_fit', INCH, 'Örnek: 0,75', 'Example: 0.75'],
    ['wrong_type', { ...NUMBER, type: 'range' }, 'Örnek: 1 ile 5', 'Example: 1 to 5'],
    [
      'invalid_date',
      { type: 'date', required: false },
      'Örnek: 30.11.2026 ya da 30.11',
      'Example: 30/11/2026 or 30/11',
    ],
  ] as const)('of %s', (code, rule, tr, en) => {
    expect(say(code, rule).example).toBe(tr)
    expect(say(code, rule, { locale: 'en' }).example).toBe(en)
  })

  it('stands only where the shape was wrong', () => {
    expect(say('required', NUMBER).example).toBeNull()
    expect(say('offline', NUMBER).example).toBeNull()
    expect(say('wrong_type', { type: 'choice', required: false }).example).toBeNull()
  })
})
