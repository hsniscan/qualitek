import { FIELD_CODES } from '@qualitek/engine/records'
import { describe, expect, it } from 'vitest'
import { READER_CODES } from '../grid/write/cell-rule.ts'
import { TARIFF, withField, withoutField } from '../test/form-fixtures.ts'
import { blocksOf } from './blocks.ts'
import { canSay, isReady, readDraft, sayDraft } from './draft.ts'
import { formMessages } from './messages-form.ts'
import { problemText } from './problem-text.ts'
import type { Draft } from './types.ts'
import { saveText } from './value-reader.ts'

const ROAD = 'rates.percent[road]'
const AIR = 'rates.percent[air]'
const read = (draft: Draft): ReturnType<typeof readDraft> => readDraft(TARIFF, draft, 'tr')
const said = (draft: Draft, lang: 'tr' | 'en' = 'tr', form = TARIFF): string | null =>
  sayDraft(form, readDraft(form, draft, lang), lang)

describe('what is typed becomes the values of a request', () => {
  it('leaves out what is empty and nests the values of a group', () => {
    const draft = {
      shapes: ['box'],
      regions: [],
      width_min: ' 2,5 ',
      note: ' ',
      [ROAD]: '10',
      [AIR]: '0',
    }
    expect(read(draft).values).toEqual({
      shapes: ['box'],
      width_min: 2.5,
      rates: { road: { percent: 10 }, air: { percent: 0 } },
    })
    expect(isReady(read(draft))).toBe(true)
  })

  it.each([
    ['on', 'wrong_type'],
    ['101', 'too_large'],
    ['-1', 'too_small'],
    ['1,25', 'too_many_decimals'],
  ])('refuses "%s" by the rule of the field: %s', (text, code) => {
    const { problems, values } = read({ [ROAD]: text })
    expect([...problems]).toEqual([[ROAD, code]])
    expect(values).toEqual({})
  })

  it('asks for a field that is needed, of every kind', () => {
    const rule = { type: 'choice', required: true, many: true, options: [] }
    const form = withField(TARIFF, { path: 'who', label: {}, rule })
    expect([...readDraft(form, { [ROAD]: '1' }, 'tr').problems]).toEqual([['who', 'required']])
  })

  it('sends one option of a field that takes one, and not a list', () => {
    const field = { path: 'who', label: {}, rule: { type: 'choice', required: false, options: [] } }
    expect(readDraft(withField(TARIFF, field), { who: ['me'] }, 'tr').values).toEqual({ who: 'me' })
  })
})

describe('a number is read as a cell of the table is', () => {
  it('reads a fraction of an inch and the unit of the field', () => {
    expect(read({ width_min: '3/4', width_max: '1 1/2 inç', [ROAD]: '%10' }).values).toEqual({
      width_min: 0.75,
      width_max: 1.5,
      rates: { road: { percent: 10 } },
    })
  })

  it('does not guess a number that could be a thousand', () => {
    const { problems, values } = read({ width_min: '1.250' })
    expect([...problems]).toEqual([['width_min', 'ambiguous_number']])
    expect(values).toEqual({})
    expect(readDraft(TARIFF, { width_min: '1.250' }, 'en').values).toEqual({ width_min: 1.25 })
  })

  it('does not take a dash for an empty field', () => {
    expect([...read({ width_min: '-' }).problems]).toEqual([['width_min', 'dash_is_not_empty']])
  })

  it.each(['link', 'date', 'file', 'boolean'])(
    'asks nothing of an empty %s field, which the window cannot write yet',
    (type) => {
      const field = { path: 'by', label: {}, rule: { type, required: false } }
      expect(readDraft(withField(TARIFF, field), {}, 'tr').problems.size).toBe(0)
    },
  )
})

describe('what the definition says of the record as a whole', () => {
  it('knows ends that are the wrong way round; equal ones are not', () => {
    const at = (min: string, max: string): number =>
      read({ width_min: min, width_max: max, [ROAD]: '1' }).reversed.size
    expect([at('6', '2'), at('2', '2'), at('2', '6'), at('6', '')]).toEqual([1, 0, 0, 0])
  })

  it('needs one of the values; zero is one, and so is one that cannot be read', () => {
    expect(read({ shapes: ['box'] }).saysNothing).toBe(true)
    expect(read({ [ROAD]: '0' }).saysNothing).toBe(false)
    expect(read({ [ROAD]: 'on' }).saysNothing).toBe(false)
  })

  it('makes up neither where the definition has none', () => {
    const plain = { ...TARIFF, ranges: [], oneOf: [] }
    expect(isReady(readDraft(plain, { width_min: '6', width_max: '2' }, 'tr'))).toBe(true)
  })
})

describe('the sentence', () => {
  it('is that of the engine, in both languages', () => {
    const draft = { shapes: ['box', 'tube'], width_min: '2', [ROAD]: '10' }
    expect(said(draft)).toBe('KT ve RL paketlerinde, 2 inç ve üstünde: KR %10')
    expect(said(draft, 'en')).toBe('BX and TB parcels, 2 inch and over: RD 10%')
  })

  it('is not said while something typed cannot be read: it would say too much', () => {
    expect(said({ width_min: 'iki', [ROAD]: '10' })).toBeNull()
    expect(said({ [ROAD]: '10' })).toBe('Bütün paketlerde: KR %10')
  })

  it('is not said of ends the wrong way round: it would read as a rule', () => {
    expect(said({ width_min: '6', width_max: '2', [ROAD]: '10' })).toBeNull()
    expect(said({ width_min: '2', width_max: '6', [ROAD]: '10' })).toContain('2 ile 6 inç arasında')
  })

  it.each(['shapes', 'width_max', 'rates.percent'])(
    'has no place at all for one who does not see %s',
    (path) => {
      const form = withoutField(TARIFF, path)
      expect(canSay(form)).toBe(false)
      expect(said({ [ROAD]: '10' }, 'tr', form)).toBeNull()
    },
  )

  it('does not depend on a field it never says', () => {
    expect(canSay(TARIFF)).toBe(true)
    expect(canSay(withoutField(TARIFF, 'note'))).toBe(true)
    expect(canSay({ ...TARIFF, sentence: null })).toBe(false)
  })
})

describe('how the fields stand together', () => {
  it('draws the ends of a range as one, short names side by side, a list behind a button', () => {
    const kinds = TARIFF.sections.map((one) => blocksOf(one, TARIFF.ranges).map(({ kind }) => kind))
    expect(kinds).toEqual([['chips', 'range', 'list'], ['numbers'], ['numbers'], ['text']])
  })

  it('draws one end alone as a number: the other is closed to the person', () => {
    const [first] = withoutField(TARIFF, 'width_max').sections
    if (first === undefined) throw new Error('no section')
    expect(blocksOf(first, TARIFF.ranges).map(({ kind }) => kind)).toEqual([
      'chips',
      'numbers',
      'list',
    ])
  })
})

describe('the texts', () => {
  it('has the same keys and no empty text in both languages', () => {
    expect(Object.keys(formMessages.en)).toEqual(Object.keys(formMessages.tr))
    for (const text of [formMessages.tr, formMessages.en].flatMap((one) => Object.values(one)))
      expect(text.trim()).not.toBe('')
  })

  it('names the limit, and says something of a code it does not know', () => {
    const rule = { type: 'number', required: false, max: 12.5 }
    expect(problemText('too_large', rule, 'tr')).toBe('Sayı en çok 12,5 olmalı.')
    expect(problemText('new_code', rule, 'en')).toBe(formMessages.en.not_accepted)
  })

  it('says why a number is not taken and how it is written', () => {
    const rule = { type: 'number', required: false, unit: 'in' }
    expect(problemText('ambiguous_number', rule, 'tr')).toBe(
      'Bu iki ayrı sayı olarak okunabilir. Binleri ayırmadan yazın. Örnek: 1250 ya da 1,25',
    )
  })

  it('gives no example that is refused in turn', () => {
    const rule = { type: 'number', required: false, unit: '%', max: 100 }
    expect(problemText('ambiguous_number', rule, 'tr')).toMatch(/Örnek: 1,25$/u)
    expect(problemText('ambiguous_number', { ...rule, decimals: 0 }, 'tr')).toMatch(/Örnek: 12$/u)
  })

  it('says of a refusal that stays what it is, not to try again', () => {
    expect(saveText('key_taken', 'tr')).toBe('Bu numara kullanılıyor.')
    expect(saveText('type_not_ready', 'tr')).toContain('şimdilik yazılamaz')
    expect(saveText('project_archived', 'tr')).toBe('Proje arşivlenmiş; artık yazılamaz.')
    expect(saveText('something_new', 'tr')).toBe(formMessages.tr.not_saved)
  })

  it.each(['network_error', 'unknown_error', 'internal_error'])(
    'does not say that nothing was saved after %s',
    (code) => {
      expect(saveText(code, 'tr')).toBe(formMessages.tr.outcome_unknown)
      expect(saveText(code, 'en')).toBe(formMessages.en.outcome_unknown)
    },
  )

  it('never speaks of a cell, a column or a key of the table', () => {
    const rules = [
      { type: 'number', required: false, unit: 'in', min: 0, max: 9, decimals: 1 },
      { type: 'number', required: false },
      { type: 'text', required: true, max: 5 },
      { type: 'choice', required: true },
    ]
    for (const code of [...FIELD_CODES, ...READER_CODES])
      for (const rule of rules) {
        expect(problemText(code, rule, 'tr')).not.toMatch(/hücre|sütun|Delete/iu)
        expect(problemText(code, rule, 'en')).not.toMatch(/\b(cell|column|Delete)\b/u)
      }
  })
})
