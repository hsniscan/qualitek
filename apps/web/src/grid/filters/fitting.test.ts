import { describe, expect, it } from 'vitest'
import { buttonWidth, fittingFilters, leastWidth, rowLook, searchLeast } from './fitting.ts'

const some = (n: number, staying: readonly number[] = []): { text: string; stays: boolean }[] =>
  Array.from({ length: n }, (_, at) => ({ text: 'on harfler', stays: staying.includes(at) }))
const ONE = buttonWidth('on harfler') + 8

describe('the filters in the row', () => {
  it('are all of them where they fit, and before anything is laid out', () => {
    expect(fittingFilters(some(3), { width: 100 + 3 * ONE, taken: 100 })).toEqual([0, 1, 2])
    expect(fittingFilters(some(3), { width: 0, taken: 100 })).toEqual([0, 1, 2])
  })

  it('are the first ones where they do not, with room for the way to the others', () => {
    expect(fittingFilters(some(5), { width: 100 + 150 + 2 * ONE, taken: 100 })).toEqual([0, 1])
    expect(fittingFilters(some(5), { width: 120, taken: 100 })).toEqual([])
  })

  it('that are set to something stay, however little room there is', () => {
    expect(fittingFilters(some(5, [3, 4]), { width: 120, taken: 100 })).toEqual([3, 4])
    const row = { width: 100 + 150 + 2 * ONE, taken: 100 }
    expect(fittingFilters(some(5, [4]), row)).toEqual([0, 4])
  })
})

describe('the look of the row', () => {
  const button = (text: string): { text: string; least: number } => ({
    text,
    least: buttonWidth(text),
  })
  const ready = button('Hazır süzgeçler')
  const others = button('Diğer süzgeçler')
  const long = 'Firma: Uydurma Çelik Konstrüksiyon ve Boru Montaj Sanayi'
  const set = {
    text: long,
    least: leastWidth('Firma: ', long),
    tightest: leastWidth('Firma: ', long, 'tightest'),
  }
  const SEARCH = searchLeast('Numarayla ara')
  const parts = { search: SEARCH, hasNone: false, canClear: true }
  const withSet = { ...parts, buttons: [ready, set, others] }

  it('is as wide as its words where there is room, and before it is laid out', () => {
    expect(rowLook(withSet, { width: 1_100, taken: 394 })).toBe('whole')
    expect(rowLook(withSet, { width: 0, taken: 394 })).toBe('whole')
  })

  it('gives way to stay one row: the search, and what a filter is set to', () => {
    // What two buttons at the end leave the filters in a window of 1440 and of 1280 pixels.
    const looks = [888, 728].map((width) => rowLook(withSet, { width, taken: 394 }))
    expect(looks).toEqual(['tight', 'tight'])
  })

  it('has an icon for "Temizle" and less of what is set before it goes on in another row', () => {
    const least =
      SEARCH + 8 + 88 + [ready, set, others].reduce((sum, one) => sum + one.least + 8, 0)
    const looks = [0, 1, 40 + 15, 40 + 16].map((by) =>
      rowLook(withSet, { width: least - 8 - by, taken: 394 }),
    )
    expect(looks).toEqual(['tight', 'tightest', 'tightest', 'wrapped'])
  })

  it('goes on in another row rather than cut a name', () => {
    // 1024, 900, 800 and 701 pixels.
    for (const width of [472, 348, 540, 441]) {
      expect(rowLook(withSet, { width, taken: 394 })).toBe('wrapped')
    }
    const names = ['Firma', 'Area', 'Weld date', 'Weld type'].map(button)
    const row = { ...parts, canClear: false, buttons: [ready, ...names, others] }
    const least = SEARCH + 8 + row.buttons.reduce((sum, one) => sum + one.least + 8, 0) - 8
    expect(rowLook(row, { width: least, taken: 224 })).toBe('tight')
    expect(rowLook(row, { width: least - 1, taken: 224 })).toBe('wrapped')
  })

  it('goes on in another row where none of the filters would stand in the one', () => {
    const row = { search: SEARCH, canClear: false, buttons: [ready, others] }
    const room = { width: 540, taken: 224 }
    expect(rowLook({ ...row, hasNone: true }, room)).toBe('wrapped')
    expect(rowLook({ ...row, hasNone: false }, room)).toBe('tight')
  })

  it('has room for a long name in the row that the filters have to themselves', () => {
    const row = { ...withSet, search: 0 }
    const alone = [700, 576, 669].map((width) => rowLook(row, { width, taken: 170 }))
    expect(alone).toEqual(['tight', 'tight', 'tight'])
  })
})

describe('the least width of a filter that is set', () => {
  it('holds its name and the beginning of what it is set to, and no more than its words', () => {
    const long = `Firma: ${'x'.repeat(60)}`
    expect(leastWidth('Firma: ', long)).toBeGreaterThan(buttonWidth('Firma: '))
    expect(leastWidth('Firma: ', long)).toBeLessThan(160)
    expect(leastWidth('RT: ', 'RT: 1')).toBe(buttonWidth('RT: 1'))
  })
})
