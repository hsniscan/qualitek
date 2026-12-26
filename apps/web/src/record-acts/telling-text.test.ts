import { describe, expect, it } from 'vitest'
import type { TableView } from '../api/views-client.ts'
import type { CellContext } from '../grid/cell-value.ts'
import type { GridRow } from '../grid/types.ts'
import { translator } from '../messages.ts'
import { columnsOfBin, tellingText } from './telling-text.ts'

// What stands under the number of a deleted record whose type has no sentence (decision 0023, NK-3 §3): two of one
// number are to be told apart. Made-up records: trees.

type Column = TableView['columns'][number]
const both = (text: string): Record<string, string> => ({ tr: text, en: text })
const column = (path: string, type = 'text', more: Partial<Column> = {}): Column => ({
  ...{ path, label: both(path), name: both(`Tree ${path}`), type },
  ...more,
})
const COLUMNS = [
  column('wood.owner'),
  column('wood', 'link', { key: true, keyPlace: 0 }),
  column('no', 'text', { key: true, keyPlace: 1 }),
  column('kind', 'choice', { list: 'kinds' }),
  column('note'),
  column('height', 'number', { unit: 'm' }),
  column('felled', 'date'),
  column('rings', 'number'),
  column('is_old', 'boolean'),
]
const view = (columns = COLUMNS, form: object | null = null): Pick<TableView, 'columns' | 'form'> =>
  ({ columns, form }) as unknown as TableView
const context = (locale: 'tr' | 'en' = 'tr'): CellContext => ({
  ...{ t: translator(locale), locale },
  lists: { kinds: [{ id: 'oak', label: both('Oak'), active: true }] },
})
const row = (values: object, more: Partial<GridRow> = {}): GridRow => ({
  ...{ id: 'r', version: 1, key: 'WOOD-1 / 07', closed: [], values: values as GridRow['values'] },
  ...more,
})
const FULL = {
  ...{ wood: { items: [{ id: 'w', key: 'WOOD-1', values: { owner: 'Deneme' } }] }, no: '07' },
  ...{ kind: 'oak', note: 'kuzeyde', height: 6.5, felled: '2026-12-12', rings: 80, is_old: false },
}

describe('what tells a deleted record from another one of its number', () => {
  it('is what stands behind the number: the first four that are filled in, as the table writes them', () => {
    expect(tellingText(view(), row(FULL), context())).toBe(
      'Oak, kuzeyde, 6,5 m, Tree felled 12.12.2026',
    )
    expect(tellingText(view(), row({ ...FULL, kind: null, note: '' }), context())).toBe(
      '6,5 m, Tree felled 12.12.2026, Tree rings 80, Tree is_old Hayır',
    )
    expect(tellingText(view(), row(FULL), context('en'))).toBe(
      'Oak, kuzeyde, 6.5 m, Tree felled 12 Dec 2026',
    )
    expect(tellingText(view(), row({ no: '07' }), context())).toBe('')
  })

  it('names a rate and a text of digits as well: alone they say nothing', () => {
    const columns = [column('share', 'number', { unit: '%' }), column('revision')]
    expect(tellingText(view(columns), row({ share: 20, revision: '0' }), context())).toBe(
      'Tree share %20, Tree revision 0',
    )
  })

  it('says nothing of what is closed to them, nor that something is', () => {
    const closed = row({ ...FULL, kind: undefined }, { closed: ['kind'] })
    expect(tellingText(view(), closed, context())).toBe(
      'kuzeyde, 6,5 m, Tree felled 12.12.2026, Tree rings 80',
    )
  })

  it('with nothing behind the number takes what stands before it; without a column of it, no part of it', () => {
    expect(tellingText(view(COLUMNS.slice(0, 3)), row(FULL), context())).toBe('Deneme')
    const unnamed = COLUMNS.map((one): Column => ({ ...one, key: undefined, keyPlace: undefined }))
    expect(tellingText(view(unnamed), row(FULL), context())).toBe('Deneme, Oak, kuzeyde, 6,5 m')
  })

  it('is asked for with the list; a type with a sentence says that instead', () => {
    expect(columnsOfBin(view())).toEqual(['kind', 'note', 'height', 'felled', 'rings', 'is_old'])
    const fields = [{ name: 'height', field: { type: 'number', inInches: false } }]
    const parts = [{ texts: [], fields, empty: null, group: null }]
    const withSentence = view(COLUMNS, {
      sentence: { parts, values: [], paths: [], languages: [] },
    })
    expect(columnsOfBin(withSentence)).toEqual(['height'])
    expect(tellingText(withSentence, row(FULL), context())).toBe('')
  })
})
