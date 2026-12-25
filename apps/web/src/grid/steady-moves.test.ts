import { describe, expect, it } from 'vitest'
import { fakeRows, tree, type FakeRows } from '../test/grid-fixtures.ts'
import type { Sight } from './pages.ts'
import { createRowStore, type RowStore } from './row-store.ts'
import type { RowPage } from './types.ts'

// Others change a list while somebody looks through it (decision 0021, section 3): no row is passed by or shown twice,
// what is on screen does not go, and no page is asked for again and again.

interface List {
  readonly store: RowStore
  readonly rows: FakeRows
  readonly look: (first: number, way?: Sight['way']) => Promise<void>
  /** What is on screen: the numbers of the trees; undefined: it is grey. */
  readonly shown: () => readonly (number | undefined)[]
  order: readonly number[]
  /** After every answer. */
  onAnswer: (() => void) | null
}
function listOf(total: number): List {
  let first = 0
  const pageAt = (offset: number, limit: number): RowPage => {
    const { order } = list
    const page = {
      rows: order.slice(offset, offset + limit).map((n) => tree(n)),
      hasMore: offset + limit < order.length,
    }
    list.onAnswer?.()
    return page
  }
  const rows = fakeRows({ total, rows: pageAt, count: () => list.order.length })
  const store = createRowStore(rows)
  const list: List = {
    ...{ store, rows, onAnswer: null, order: Array.from({ length: total }, (_, n) => n) },
    look: async (to, way = 1) => {
      first = to
      store.look({ first, end: first + 20, way })
      await rows.answer()
    },
    shown: () =>
      Array.from({ length: 20 }, (_, i) => {
        const id = store.seen().rowAt(first + i)?.id
        return id === undefined ? undefined : Number(id.slice('tree-'.length))
      }),
  }
  return list
}
const run = (from: number, count: number): readonly number[] =>
  Array.from({ length: count }, (_, i) => from + i)

describe('a list that others change', () => {
  it.each([
    ['one comes in above', (order: readonly number[], n: number) => [10_000 + n, ...order]],
    ['one leaves above', (order: readonly number[]) => order.slice(1)],
  ])('with every answer, where two pages are in sight: %s', async (_name, change) => {
    const list = listOf(2_000)
    await list.look(0)
    let n = 0
    list.onAnswer = () => {
      list.order = change(list.order, (n += 1))
    }
    for (const first of [90, 190, 290, 390]) {
      const before = list.rows.asked.length
      await list.look(first)
      expect(list.shown()).toEqual(run(first, 20))
      // The one ahead, and once more where that has moved.
      expect(list.rows.asked.length - before).toBeLessThanOrEqual(3)
    }
    expect(list.store.seen().isMoved).toBe(true)
  })

  it('the page they are in is not let go of because the one ahead has moved', async () => {
    const list = listOf(1_000)
    await list.look(0)
    list.order = list.order.slice(3)
    // The row 101 stands on the page before by now, for the server.
    await list.look(101)
    await list.look(150)
    await list.look(101, -1)
    expect(list.shown()).toEqual(run(101, 20))
  })

  it('once it is known by how much, a page costs one question again', async () => {
    const list = listOf(3_000)
    await list.look(0)
    list.order = [10_000, 10_001, ...list.order]
    await list.look(190)
    const { length } = list.rows.asked
    for (let first = 290; first < 1_290; first += 100) await list.look(first)
    expect(list.rows.asked.length - length).toBe(10)
    expect(list.shown()).toEqual(run(1_190, 20))
  })

  it('nothing is asked for again and again, however far from the row they stand in they look', async () => {
    const list = listOf(20_000)
    for (let first = 0; first < 3_500; first += 100) await list.look(first)
    list.store.stand(3_300)
    await list.look(12_000)
    const { length } = list.rows.asked
    for (let first = 12_001; first < 12_040; first += 1) await list.look(first)
    expect(list.rows.asked.length).toBe(length)
    // And the page they stand on is there.
    for (let first = 13_000; first < 17_000; first += 100) await list.look(first)
    expect(list.store.seen().rowAt(3_300)?.id).toBe('tree-3300')
    expect(list.store.seen().rowAt(3_100)).toBeUndefined()
  })

  it('ends with its last page, also where that has but the first row after it', async () => {
    const list = listOf(201)
    // Up from the end: the last page is there, and the question for the one before it ends with its only row.
    await list.look(200)
    await list.look(180, -1)
    await list.look(101, -1)
    expect(list.store.seen().total).toBe(201)
    expect(list.store.seen().rowAt(200)?.id).toBe('tree-200')
  })
})

describe('what a row that is on its way is counted from, when the list is read again', () => {
  const EDGE = { first: 185, end: 205, way: 1 } as const
  /** The page after the one in sight is on its way; `change`: by others, before it is read again. */
  async function readAgain(change: (order: readonly number[]) => readonly number[]): Promise<{
    readonly list: List
    readonly anchor: number
  }> {
    const list = listOf(1_000)
    await list.look(150, -1)
    expect(list.store.seen().rowAt(205)).toBeUndefined()
    list.order = change(list.order)
    list.store.refresh()
    const anchor = list.store.seen().anchorOf(205)
    list.store.look(EDGE)
    await list.rows.answer()
    return { list, anchor: anchor ?? NaN }
  }

  it('is still that where the page has come as it was', async () => {
    const { list, anchor } = await readAgain((order) => order)
    expect(list.store.seen().rowAt(205)?.id).toBe('tree-205')
    expect(list.store.seen().isAnchored(205, anchor)).toBe(true)
  })

  it('is not where others have moved it', async () => {
    const { list, anchor } = await readAgain((order) => [10_000, ...order])
    expect(list.store.seen().rowAt(205)?.id).toBe('tree-204')
    expect(list.store.seen().isAnchored(205, anchor)).toBe(false)
  })

  it('no page goes from the screen before it is read again', async () => {
    const list = listOf(1_000)
    await list.look(0)
    await list.look(190)
    list.order = [10_000, ...list.order]
    list.store.refresh()
    await list.rows.answerOne()
    expect(list.store.seen().rowAt(195)?.id).toBe('tree-194')
    expect(list.shown()).not.toContain(undefined)
    await list.rows.answer()
    expect(list.shown()).toEqual(run(189, 20))
  })
})
