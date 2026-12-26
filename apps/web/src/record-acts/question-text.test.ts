import { describe, expect, it } from 'vitest'
import type { Sentence } from '@qualitek/engine/records'
import type { TableView } from '../api/views-client.ts'
import type { CellContext } from '../grid/cell-value.ts'
import type { GridColumn, GridRow } from '../grid/types.ts'
import { translator } from '../messages.ts'
import type { Linkers } from './deletion-run.ts'
import {
  aboutOthers,
  changeLines,
  columnsAsked,
  linkedLines,
  reasonText,
  rowSentence,
  type AskedView,
} from './question-text.ts'

// The words of the question whether a record is to be deleted, and of what kept it from being (decision 0023, NK-3 §2,
// §5), with made-up records: rules for lifts.

const both = (text: string): Record<string, string> => ({ tr: text, en: text })
const column = (path: string, type = 'number'): GridColumn => ({
  ...{ path, label: both(path), name: both(path.toUpperCase()), type },
})
/** "from 6: brakes 20": the lower end, and the share of each check. */
const SENTENCE: Sentence = {
  parts: [
    {
      texts: [{ names: ['low'], text: { tr: '{low} üstünde', en: 'above {low}' } }],
      fields: [{ name: 'low', field: { type: 'number', inInches: false } }],
      ...{ empty: { tr: 'Hepsinde', en: 'All' }, group: null },
    },
  ],
  values: [
    {
      texts: [{ names: ['share'], text: { tr: '{item} %{share}', en: '{item} {share}%' } }],
      fields: [{ name: 'share', field: { type: 'number', inInches: false } }],
      empty: null,
      group: {
        id: 'checks',
        items: [
          { id: 'brake', texts: both('Fren') },
          { id: 'rope', texts: both('Halat') },
        ],
      },
    },
  ],
  ...{ paths: ['low', 'checks.share'], languages: ['tr', 'en'] },
}
const COLUMNS = ['rule_no', 'low', 'brake.share', 'rope.share'].map((path) => {
  const [item, field] = path.split('.')
  if (field === undefined) return column(path)
  return { ...column(path), top: { id: `checks.${item ?? ''}`, label: both(item ?? '') } }
})
const view = (more: Partial<AskedView> = {}): AskedView => ({
  columns: COLUMNS as TableView['columns'],
  form: { sentence: SENTENCE } as unknown as TableView['form'],
  ...{ waits: 'standing', fills: true, appliesTo: [both('Lift')] },
  ...more,
})
const row = (values: object, closed: readonly string[] = []): GridRow => ({
  ...{ id: 'r', version: 1, key: 'K-3', values: values as GridRow['values'], closed },
})
const FULL = { rule_no: 'K-3', low: 6, checks: { brake: { share: 20 }, rope: { share: null } } }

describe('what the record says', () => {
  it('is its sentence, where all of it was read', () => {
    expect(rowSentence(view(), row(FULL), 'tr')).toBe('6 üstünde: Fren %20')
    expect(rowSentence(view(), row({ ...FULL, low: null }), 'tr')).toBe('Hepsinde: Fren %20')
  })

  it('is nothing where a word of it was not read, or is closed: it would look wider than it is', () => {
    const { low, ...without } = FULL
    expect(low).toBe(6)
    expect(rowSentence(view(), row(without), 'tr')).toBeNull()
    expect(rowSentence(view(), row({ ...FULL, checks: { brake: { share: 20 } } }), 'tr')).toBeNull()
    expect(rowSentence(view(), row(FULL, ['low']), 'tr')).toBeNull()
    expect(rowSentence(view(), row(FULL, ['checks']), 'tr')).toBeNull()
    expect(rowSentence(view({ form: null }), row(FULL), 'tr')).toBeNull()
  })

  it('every word of it is asked for, also those the table does not show', () => {
    const columns = COLUMNS.slice(0, 3) as TableView['columns']
    expect(columnsAsked(view({ columns }))).toEqual(['rule_no', 'low', 'brake.share', 'rope.share'])
    expect(columnsAsked(view({ form: null }))).toEqual(COLUMNS.map(({ path }) => path))
    // the server takes no more than so many: those of the table come first
    const many = Array.from({ length: 199 }, (_, n) => column(`c${String(n)}`))
    const asked = columnsAsked(view({ columns: many as TableView['columns'] }))
    expect([asked.length, asked.slice(0, 199)]).toEqual([200, many.map(({ path }) => path)])
  })
})

describe('what becomes of others', () => {
  it('how many have a value of the row', () => {
    expect(aboutOthers(view(), 1_120, 'tr')).toEqual({
      strong: '1.120 kaydın',
      text: 'değeri bu satırdan geliyor (Lift). Silince o değerler kendiliğinden değişmez; tablonun üstündeki “Uygula” onları kalan kurallara göre yeniler.',
    })
    expect(aboutOthers(view({ appliesTo: undefined }), 2, 'tr').text).toMatch(/geliyor\. Silince/)
  })

  it('that nobody knows is not told as none; that there is none is not told', () => {
    expect(aboutOthers(view(), null, 'tr').text).toContain('kayıtlar olabilir')
    // of whoever does not put the rules to the records
    expect(aboutOthers(view({ fills: undefined, waits: 'rules' }), null, 'tr').text).toContain(
      'kayıtlar olabilir',
    )
  })

  it('in a table of no rules: that all of the record goes', () => {
    const plain = view({ fills: undefined, waits: null, appliesTo: undefined })
    expect(aboutOthers(plain, null, 'tr').text).toContain('Yalnız bir hücresi yanlışsa silmeyin')
  })
})

describe('what somebody else has changed', () => {
  const context: CellContext = { t: translator('tr'), locale: 'tr', lists: {} }
  const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((path) => column(path))
  const wide = view({ columns: many as TableView['columns'] })

  it('names each column with what stood and what stands there', () => {
    expect(changeLines(wide, row({ a: null, b: 1 }), row({ a: 5, b: 1 }), context)).toEqual([
      'A: boş → 5',
    ])
  })

  it('five of them, and the others are counted', () => {
    const now = row(Object.fromEntries(many.map(({ path }) => [path, 1])))
    const lines = changeLines(wide, row({}), now, context)
    expect(lines).toHaveLength(6)
    expect(lines.at(-1)).toBe('2 sütun daha değişti.')
  })

  it('one the table does not show is told of all the same', () => {
    expect(changeLines(wide, row({ a: 1 }), row({ a: 1, note: 'x' }), context)).toEqual([
      'Bu tabloda görünmeyen bir bilgi değişti.',
    ])
  })
})

describe('what is linked to it', () => {
  const linkers = (type: string, ...keys: readonly (string | null)[]): Linkers =>
    keys.map((key, n) => ({ type, label: both(type), id: `${type}-${String(n)}`, key }))
  const lines = (all: Linkers, hasHidden = false): readonly string[] =>
    linkedLines({ linkers: all, hasHidden }, 'ISO-1', 'tr')

  it('by their types and short numbers, five of each', () => {
    const all = [
      ...linkers('Spool', 'ISO-1 / SP-01', 'ISO-1 / SP-02'),
      ...linkers('Weld', ...[1, 2, 3, 4, 5, 6].map((n) => `ISO-1 / SP-01 / W0${String(n)}`)),
    ]
    expect(lines(all)).toEqual([
      'Ona bağlı kayıtlar var. Spool: SP-01, SP-02. Weld: W01, W02, W03, W04, W05 ve başkaları.',
      'Önce onları silin ya da başka kayda bağlayın.',
    ])
  })

  it('two that end alike are told apart', () => {
    const all = linkers('Weld', 'ISO-1 / SP-01 / W01', 'ISO-1 / SP-02 / W01', 'ISO-1 / SP-02 / W02')
    expect(lines(all)[0]).toContain('Weld: SP-01 / W01, SP-02 / W01, W02.')
  })

  it('those without a number are counted, or said to be there', () => {
    expect(lines(linkers('Taslak', null, null))[0]).toContain('Taslak: 2 kayıt.')
    expect(lines(linkers('Taslak', 'T-1', null))[0]).toContain('Taslak: T-1 ve başkaları.')
  })

  it('as many as are ever told: there may be others the server has not come to', () => {
    const all = linkers('Weld', ...Array.from({ length: 20 }, (_, n) => `W${String(n)}`))
    expect(lines(all)[0]).toMatch(/ve başkaları\. Başka kayıtlar da olabilir\.$/)
    expect(lines(all.slice(1))[0]).not.toContain('olabilir')
  })

  it('one the person does not see is told as that alone', () => {
    expect(lines(linkers('Spool', 'ISO-1 / SP-01'), true)[0]).toBe(
      'Ona bağlı kayıtlar var. Spool: SP-01. Görmediğiniz bir kayıt da ona bağlı.',
    )
    expect(lines([], true)).toEqual(['Görmediğiniz bir kayıt ona bağlı.'])
  })
})

it('a reason nobody has thought of is a mistake of the program', () => {
  expect(reasonText('forbidden', 'tr')).toBe('Bu kaydı silme yetkiniz yok.')
  expect(reasonText('request_taken', 'tr')).toBe('Programda bir hata oldu.')
})
