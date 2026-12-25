import { describe, expect, it } from 'vitest'
import { tree, treeId } from '../test/grid-fixtures.ts'
import {
  nextPage,
  pageBeside,
  placeOf,
  rowIn,
  totalAfter,
  withPage,
  type Pages,
  type Sight,
} from './pages.ts'
import type { RowPage } from './types.ts'

const page = (from: number, length = 100, hasMore = true): RowPage => ({
  rows: Array.from({ length }, (_, i) => tree(from + i)),
  hasMore,
})
const sight = (first: number, end: number, way: 1 | -1 = 1): Sight => ({ first, end, way })
const read =
  (...pages: readonly number[]) =>
  (at: number): boolean =>
    pages.includes(at)
const from = (...numbers: readonly number[]): Pages =>
  new Map(numbers.map((n) => [n, page(n * 100).rows]))

describe('the page to ask for next', () => {
  it('is the one on screen, then the next one the way the person is going', () => {
    expect(nextPage(read(), sight(0, 20), 10_000)).toBe(0)
    expect(nextPage(read(0), sight(0, 20), 10_000)).toBe(1)
    expect(nextPage(read(0, 1), sight(0, 20), 10_000)).toBeNull()
    expect(nextPage(read(5), sight(510, 530, -1), 10_000)).toBe(4)
    expect(nextPage(read(4, 5), sight(510, 530, -1), 10_000)).toBeNull()
  })

  it('starts with the page the person comes to first where two are on screen', () => {
    expect(nextPage(read(), sight(290, 310), 10_000)).toBe(2)
    expect(nextPage(read(), sight(290, 310, -1), 10_000)).toBe(3)
    expect(nextPage(read(2, 3), sight(290, 310), 10_000)).toBe(4)
    expect(nextPage(read(2, 3), sight(290, 310, -1), 10_000)).toBe(1)
  })

  it('is never one on the way of a jump', () => {
    expect(nextPage(read(0, 1), sight(50_000, 50_020), 100_000)).toBe(500)
    expect(nextPage(read(0, 1, 500), sight(50_000, 50_020), 100_000)).toBe(501)
  })

  it('is none before the first row or after the last', () => {
    expect(nextPage(read(0), sight(0, 20, -1), 10_000)).toBeNull()
    expect(nextPage(read(2), sight(240, 250), 250)).toBeNull()
    expect(nextPage(read(0), sight(0, 1), 0)).toBeNull()
  })
})

describe('the page a row that is on its way is counted from', () => {
  it('is the nearer one beside its own, or the other one', () => {
    expect([pageBeside(from(1, 3), 210), pageBeside(from(1, 3), 290)]).toEqual([1, 3])
    expect([pageBeside(from(1), 290), pageBeside(from(3), 210)]).toEqual([1, 3])
    expect(pageBeside(from(0, 4), 210)).toBeNull()
  })

  it('is on the side of the row they go on from', () => {
    expect([pageBeside(from(1, 3), 290, 180), pageBeside(from(1, 3), 210, 320)]).toEqual([1, 3])
    expect(pageBeside(from(3), 210, 180)).toBeNull()
  })

  it('is none that ends before its last row: others may come between', () => {
    const pages = new Map([[1, page(100, 40).rows]])
    expect(pageBeside(pages, 205)).toBeNull()
    expect(pageBeside(new Map([[3, page(300, 40).rows]]), 205)).toBe(3)
  })
})

describe('the pages that are kept', () => {
  it('let go of one that has a record of the new page: it is out of date', () => {
    // A row came in above: what was the last of page 0 is now the first of page 1.
    const shifted: RowPage = { rows: [tree(99), ...page(100, 99).rows], hasMore: true }
    const pages = withPage(from(0, 2), 1, shifted, sight(100, 120))
    expect([...pages.keys()].sort()).toEqual([1, 2])
    expect(placeOf(pages, treeId(99))).toBe(100)
  })

  it('are thirty, the nearest ones', () => {
    const all = from(...Array.from({ length: 30 }, (_, i) => i))
    const pages = withPage(all, 30, page(3_000), sight(3_000, 3_020))
    expect(pages.size).toBe(30)
    expect(pages.has(0)).toBe(false)
    expect(pages.has(30)).toBe(true)
  })

  it('and the one of the row somebody stands in, however far that is', () => {
    const all = from(...Array.from({ length: 30 }, (_, i) => i))
    const pages = withPage(all, 30, page(3_000), { ...sight(3_000, 3_020), stand: 5 })
    expect([pages.size, pages.has(0), pages.has(1)]).toEqual([30, true, false])
  })

  it('know the row at a place, and the place of a record', () => {
    const pages = from(3)
    expect(rowIn(pages, 342)?.id).toBe(treeId(342))
    expect(rowIn(pages, 42)).toBeUndefined()
    expect(placeOf(pages, treeId(342))).toBe(342)
    expect(placeOf(pages, treeId(42))).toBeNull()
  })
})

describe('how many rows there are', () => {
  it('is what was counted, unless a page shows otherwise', () => {
    expect(totalAfter(5_000, 0, page(0))).toBe(5_000)
    expect(totalAfter(150, 1, page(100))).toBe(201)
    expect(totalAfter(5_000, 2, page(200, 30, false))).toBe(230)
    expect(totalAfter(5_000, 9, page(900, 0, false))).toBe(900)
    expect(totalAfter(700, 9, page(900, 0, false))).toBe(700)
    expect(totalAfter(5_000, 0, page(0, 0, false))).toBe(0)
    expect(totalAfter(null, 0, page(0))).toBeNull()
    expect(totalAfter(null, 3, page(300, 0, false))).toBe(300)
  })
})
