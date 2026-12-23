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
    ['wrong_type', { ...NUMBER, unit: 'in' }, 'Örnek: 3/4 ya da 0,75', 'Example: 3/4 or 0.75'],
    ['ambiguous_number', NUMBER, 'Örnek: 12000 ya da 12', 'Example: 12000 or 12'],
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
