import { describe, expect, it } from 'vitest'
import { translator } from '../../messages.ts'
import { column, tree } from '../../test/grid-fixtures.ts'
import { cellText, cellView, type CellContext } from '../cell-value.ts'
import { isMarkOffered, markChoices, markFilter } from './mark-filters.ts'
import { doubtText, marksFrom, marksWithout, pathOf } from './marks.ts'

// What an upload has left on a record that is to be looked at (decision 0034, sections 4a and 4c).

const context: CellContext = {
  ...{ t: translator('tr'), locale: 'tr', lists: {} },
  doubts: { late: { tr: 'Bakım, dikimden önce.', en: 'Care is before planting.' } },
}
const row = { ...tree(1, { planted: null, height: 6 }), texts: { planted: 'K-014', owner: 'B-9' } }

describe('a text that does not fit', () => {
  it('stands where the value would, with the reason in words', () => {
    const view = cellView(row, column('planted', 'Dikim', 'date'), context)
    expect(view).toEqual({ kind: 'value', text: 'K-014', misfit: 'unfit' })
    expect(cellText(view, context)).toBe('K-014 (bu sütuna uymuyor)')
    const link = cellView(row, column('owner', 'Sahibi', 'link'), context)
    expect(cellText(link, context)).toBe('B-9 (tanımsız ya da size açık değil)')
  })

  it('is not told where the field is closed, nor where a value stands', () => {
    const closed = { ...row, closed: ['planted'] }
    expect(cellView(closed, column('planted', 'Dikim', 'date'), context).kind).toBe('closed')
    const both = { ...row, texts: { height: 'x' } }
    expect(cellView(both, column('height', 'Boy', 'number'), context)).toMatchObject({ text: '6' })
  })

  it.each([
    [{ field: 'day' }, 'day'],
    [{ field: 'crew', slot: 1 }, 'crew[1]'],
    [{ field: 'sides.grade', item: 'left' }, 'left.grade'],
  ])('of %j is at %s', (spot, path) => {
    expect(pathOf(spot)).toBe(path)
  })
})

describe('a doubtful value', () => {
  it('has the words of its rule; a rule nobody names says only that it is to be looked at', () => {
    const doubts = [
      { path: 'care', rule: 'late' },
      { path: 'planted', rule: '$ahead' },
      { path: 'height', rule: 'lost' },
    ]
    const said = (path: string): string | null => doubtText({ doubts }, path, context)
    expect(said('care')).toBe('Kontrol edin: Bakım, dikimden önce.')
    expect(said('planted')).toBe('Kontrol edin: Bu tarih bugünden sonra.')
    expect(said('height')).toBe('Kontrol edin')
    expect(said('note')).toBeNull()
  })
})

describe('of a newer row', () => {
  it('only the places it tells of are taken', () => {
    const newer = { texts: { b: '2' }, doubts: [{ path: 'a', rule: 'x' }] }
    expect(marksFrom({ texts: { a: '1', c: '3' } }, newer, ['a', 'b'])).toEqual({
      texts: { b: '2', c: '3' },
      doubts: [{ path: 'a', rule: 'x' }],
    })
    expect(marksWithout({ texts: { a: '1' } }, ['a'])).toEqual({})
  })
})

describe('the two filters', () => {
  it('are offered where there can be something, and asked for in the words of the server', () => {
    const ids = (view: Parameters<typeof markChoices>[0]): readonly string[] =>
      markChoices(view, context).map(({ id }) => id)
    expect(ids({})).toEqual([])
    expect(ids({ texts: true, doubts: {} })).toEqual(['$texts', '$doubts'])
    expect(isMarkOffered({ texts: true }, '$doubts')).toBe(false)
    expect(markFilter('$texts')).toEqual({ has_text: true })
    expect(markFilter('$doubts')).toEqual({ has_doubt: true })
    expect(markFilter('open_ones')).toBeUndefined()
  })
})
