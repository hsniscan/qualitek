import { describe, expect, it } from 'vitest'
import { buttonWidth, fittingFilters } from './fitting.ts'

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
