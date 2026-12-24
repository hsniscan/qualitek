import { describe, expect, it } from 'vitest'
import type { PastField } from '../../api/records-client.ts'
import { translator, type Locale } from '../../messages.ts'
import type { CellContext } from '../cell-value.ts'
import { deedText, fieldText, momentText, valueText, whoText } from './history-text.ts'
import { historyEn, historyTr } from './messages-history.ts'
import { field, linked, uuid } from './test-history.ts'

const context = (locale: Locale): CellContext => ({
  ...{ t: translator(locale), locale },
  lists: { kinds: [{ id: 'oak', label: { tr: 'Meşe', en: 'Oak' } }] },
})
const inTurkish = context('tr')
const said = (value: unknown, more: Partial<PastField> = {}): string | null =>
  valueText(value, field('any', 'Alan', more), inTurkish)

describe('a value', () => {
  it.each<[string, unknown, Partial<PastField>, string | null]>([
    ['nothing', null, {}, null],
    ['a text', 'H-1', {}, 'H-1'],
    ['a number with its unit', 6.5, { type: 'number', unit: 'in' }, '6,5 in'],
    ['a day', '2026-12-04', { type: 'date' }, '04.12.2026'],
    ['yes or no', false, { type: 'boolean' }, 'Hayır'],
    ['an option', 'oak', { type: 'choice', list: 'kinds' }, 'Meşe'],
    // the id of an option is no word either
    [
      'an option there is no more',
      'elm',
      { type: 'choice', list: 'kinds' },
      'Burada gösterilemiyor',
    ],
    ['one of several', ['oak', 'elm'], { type: 'choice', list: 'kinds' }, 'Burada gösterilemiyor'],
    ['a link', linked(1, 'ISO-1 / SP-02'), { type: 'link' }, 'ISO-1 / SP-02'],
    [
      'a link to what was deleted',
      linked(1, 'K-1', 0, { deleted: true }),
      { type: 'link' },
      'K-1 (silinmiş)',
    ],
    ['a link to what has no number', linked(1, null), { type: 'link' }, 'Burada gösterilemiyor'],
    ['a company', { id: uuid(1), name: 'Taşeron A' }, { type: 'party' }, 'Taşeron A'],
    ['another company', { other: true }, { type: 'party' }, 'Başka bir firma'],
    ['somebody', { id: uuid(1), name: 'Ada Örnek' }, { type: 'user' }, 'Ada Örnek'],
    ['somebody else', { other: true }, { type: 'user' }, 'Başka firmadan bir kişi'],
    ['what cannot be told', { unshown: true }, { type: 'file' }, 'Burada gösterilemiyor'],
    ['no list', 'oak', { type: 'choice' }, 'Burada gösterilemiyor'],
  ])('%s', (_name, value, more, text) => {
    expect(said(value, more)).toBe(text)
  })

  it('of a field without a name is not written as it came', () => {
    expect(valueText(uuid(1), null, inTurkish)).toBe('Burada gösterilemiyor')
    expect(fieldText(null, 'tr')).toBe('Adı bilinmeyen alan')
  })
})

it('who did it is a name, or why there is none', () => {
  expect(whoText({ id: uuid(1), name: 'Ada Örnek' }, 'tr')).toBe('Ada Örnek')
  expect(whoText({ other: true }, 'tr')).toBe('Başka firmadan bir kişi')
  expect(whoText(null, 'tr')).toBe('Projeden ayrılmış bir kişi')
})

it('an opening says how much was filled in, once all of it is known', () => {
  const opened = (filled: number | null, locale: Locale = 'tr'): string =>
    deedText({ did: 'opened', filled }, context(locale))
  expect([null, 0, 1, 12].map((n) => opened(n))).toEqual([
    ...['Kaydı açtı', 'Kaydı açtı', 'Kaydı açtı, 1 alanı doldurdu'],
    'Kaydı açtı, 12 alanı doldurdu',
  ])
  expect(opened(1, 'en')).toBe('Opened the record and filled in 1 field')
  const party = { id: uuid(1), name: 'Taşeron A' }
  expect(deedText({ did: 'given', party }, inTurkish)).toBe('İş verildi: Taşeron A')
  expect(deedText({ did: 'taken', party: { unshown: true } }, inTurkish)).toBe(
    'İş geri alındı: Burada gösterilemiyor',
  )
})

it('the moment is that of the project, not of the reader', () => {
  const at = '2026-12-25T21:32:00.000Z'
  expect(momentText(at, 'tr', 'Europe/Istanbul')).toBe('26.12.2026 00:32')
  expect(momentText(at, 'tr', 'America/New_York')).toBe('25.12.2026 16:32')
  expect(momentText(at, 'en', 'Europe/Istanbul')).toBe('26 Dec 2026, 00:32')
  expect(momentText(at, 'tr', 'Nowhere/None')).toBe(at)
  expect(momentText('soon', 'tr', 'UTC')).toBe('soon')
})

it('says everything in both languages, with the same parts to fill in', () => {
  const parts = (text: string): readonly string[] => (text.match(/\{\w+\}/g) ?? []).toSorted()
  expect(Object.keys(historyEn)).toEqual(Object.keys(historyTr))
  for (const [key, text] of Object.entries(historyTr))
    expect(parts(historyEn[key as keyof typeof historyTr]), key).toEqual(parts(text))
})
