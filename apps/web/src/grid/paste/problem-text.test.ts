import { FIELD_CODES } from '@qualitek/engine/records'
import { describe, expect, it } from 'vitest'
import { READER_CODES } from '../write/cell-rule.ts'
import type { ClipboardCode } from './clipboard.ts'
import type { NotMapped } from './headings.ts'
import { pasteEn, pasteMessages, pasteTr, sayIn, type PasteMessageKey } from './messages-paste.ts'
import {
  cellProblemText,
  clipboardText,
  notMappedText,
  numberText,
  rowText,
} from './problem-text.ts'
import type { PasteCode, RowCode } from './read-block.ts'

const LOCALES = ['tr', 'en'] as const
const places = (text: string): readonly string[] =>
  [...new Set(text.match(/\{\w+\}/g) ?? [])].toSorted()

describe('the texts', () => {
  it('are there in both languages, with the same places to fill', () => {
    expect(Object.keys(pasteEn)).toEqual(Object.keys(pasteTr))
    for (const [key, text] of Object.entries(pasteTr)) {
      expect(places(pasteEn[key as PasteMessageKey]), key).toEqual(places(text))
    }
  })

  it('use the words of the other pages, and promise nothing that is not there', () => {
    for (const text of [...Object.values(pasteTr), ...Object.values(pasteEn)]) {
      expect(text).not.toMatch(
        /firma|company|şifre|bayt|byte|null|pano\b|clipboard|\u2014|\u2013/iu,
      )
      expect(text.trim(), text).toBe(text)
    }
  })

  // A name of the definition takes no ending: nobody knows which it would be.
  it('put no ending to a name', () => {
    for (const text of Object.values(pasteTr)) expect(text).not.toMatch(/\}[’'\p{L}]/u)
  })

  it('leave a place that nothing was given for as it is, and never read more into a value', () => {
    expect(sayIn('tr')('goes_to', {})).toBe('{heading}: programdaki sütun')
    expect(sayIn('tr')('goes_to', { heading: '{n} $& toString' })).toBe(
      '{n} $& toString: programdaki sütun',
    )
  })
})

describe('every code', () => {
  const PASTED: readonly PasteCode[] = [
    ...(['formula_error', 'too_narrow', 'exponent', 'ditto_sign', 'no_year'] as const),
    ...(['ambiguous_date', 'other_date_order', 'serial_day', 'other_decimal_sign'] as const),
    ...(['ambiguous_percent', 'nothing_not_said', 'several_lines'] as const),
  ]
  const ROWS: readonly RowCode[] = [
    ...(['key_part_not_said', 'key_part_left_out', 'nothing_above'] as const),
    ...(['key_part_missing', 'key_part_problem'] as const),
  ]
  const CLIPBOARD: readonly ClipboardCode[] = [
    ...(['empty', 'too_long', 'too_many_rows', 'too_many_columns'] as const),
    ...(['uneven_rows', 'unclear_quotes'] as const),
  ]
  const WHY: readonly NotMapped[] = [
    ...(['no_heading', 'no_such_column', 'twice_in_sheet', 'twice_in_table'] as const),
    ...(['not_writable', 'under_another'] as const),
  ]
  const rule = { type: 'number', required: false, unit: 'in', decimals: 2, min: 0, max: 60 }

  it.each(LOCALES)('has a sentence of its own in %s, with nothing left to fill', (locale) => {
    const all = [
      ...[...PASTED, ...FIELD_CODES, ...READER_CODES].map((code) =>
        cellProblemText(code, rule, locale),
      ),
      ...ROWS.map((code) => rowText(code, locale)),
      ...CLIPBOARD.map((code) => clipboardText({ code, count: 12_345 }, locale)),
      ...WHY.map((code) => notMappedText(code, locale)),
      ...(['missing', 'not_said'] as const).map((kind) =>
        numberText({ kind, paths: ['a'] }, 'Alan', locale),
      ),
      numberText({ kind: 'no_key' }, '', locale),
    ]
    for (const text of all) expect(text).not.toMatch(/[{}]|undefined|NaN/)
    expect(new Set(PASTED.map((code) => cellProblemText(code, rule, locale))).size).toBe(
      PASTED.length,
    )
    // a worksheet has no key to press; that a link is malformed only the server says
    const link = cellProblemText('link_malformed', rule, locale)
    for (const text of all.filter((one) => one !== link))
      expect(text).not.toMatch(/Delete|Listeden|from the list/)
  })

  it('says of a cell of several lines what it is in the worksheet, and what to do', () => {
    const rule = { type: 'text', required: false }
    const cell = cellProblemText('several_lines', rule, 'tr')
    const block = clipboardText({ code: 'unclear_quotes' }, 'tr')
    for (const text of [cell, block]) {
      expect(text).toContain('Alt+Enter')
      expect(text).toContain('tek satıra')
      expect(text).toContain('yeniden kopyalayın')
      expect(text).not.toContain('görünmeyen')
    }
    expect(block).toContain('hiçbir hücre okunmadı')
  })

  it('says how many there are and how many would do', () => {
    expect(clipboardText({ code: 'too_many_rows', count: 11_659 }, 'tr')).toContain(
      '11.659 satır kopyaladınız. Bir seferde en çok 1.000 satır okunur',
    )
  })
})

it('no text has the name of a column of its own', () => {
  expect(Object.values(pasteMessages.tr).join(' ')).not.toMatch(/kaynak|weld|spool|izometri/iu)
})
