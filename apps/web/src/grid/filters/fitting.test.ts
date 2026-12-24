import { describe, expect, it } from 'vitest'
import { buttonWidth, fittingFilters, rowLook } from './fitting.ts'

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
  const long = 'Firma: Uydurma Çelik Konstrüksiyon ve Boru Montaj Sanayi'
  const parts = {
    hasSearch: true,
    buttons: ['Hazır süzgeçler', long, 'Diğer süzgeçler'],
    canClear: true,
  }
  const at = (width: number, more: Partial<typeof parts> = {}): string =>
    rowLook({ ...parts, ...more }, { width, taken: 406 })

  it('is as wide as its words where there is room, and before it is laid out', () => {
    expect([at(1_100), at(0)]).toEqual(['whole', 'whole'])
  })

  it('gives way to stay one row with one long name', () => {
    // What "Sütuna git" and "Sütunlar" leave the filters in a window of 1440, 1280 and 800 pixels.
    expect([888, 728, 540].map((width) => at(width))).toEqual(['tight', 'tight', 'tight'])
  })

  it('goes on in another row where not even that is enough', () => {
    // 1024, 900 and 701 pixels; without a long name each of them is one row.
    const narrow = [472, 348, 441]
    expect(narrow.map((width) => at(width))).toEqual(['wrapped', 'wrapped', 'wrapped'])
    const empty = { buttons: ['Hazır süzgeçler', 'Diğer süzgeçler'], canClear: false }
    expect(narrow.map((width) => at(width, empty))).toEqual(['tight', 'tight', 'tight'])
  })

  it('has room for a long name in the row that the filters have to themselves', () => {
    const row = { ...parts, hasSearch: false }
    const alone = [700, 576, 669].map((width) => rowLook(row, { width, taken: 170 }))
    expect(alone).toEqual(['tight', 'tight', 'tight'])
  })
})
