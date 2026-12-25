import { describe, expect, it } from 'vitest'
import { tree, treeId } from '../test/grid-fixtures.ts'
import type { Pages } from './pages.ts'
import { createRowStore } from './row-store.ts'
import { NO_SHIFT, readPage, type SteadyPage } from './steady-pages.ts'
import type { GridRow, RowPage, RowSource } from './types.ts'

// One page of a list somebody writes in (decision 0024, section 4): what may be taken for the row beside it.

const run = (from: number, end: number): readonly number[] =>
  Array.from({ length: end - from }, (_, i) => from + i)
const rowsOf = (trees: readonly number[]): readonly GridRow[] => trees.map((n) => tree(n))
const numbers = (page: RowPage | 'busy' | null): readonly number[] =>
  page === null || page === 'busy' ? [] : page.rows.map(({ id }) => Number(id.slice(5)))

interface List {
  /** As it is at the server now. */
  readonly order: () => readonly number[]
  readonly page: number
  readonly pages: Pages
  readonly written: readonly number[]
  readonly onAsk?: () => void
}
function ask({ order, page, pages, written, onAsk }: List): SteadyPage {
  return {
    ...{ page, pages, shift: NO_SHIFT },
    rows: ({ offset, limit }) => {
      const now = order()
      onAsk?.()
      const rows = rowsOf(now.slice(offset, offset + limit))
      return Promise.resolve({ rows, hasMore: offset + limit < now.length })
    },
    written: () => new Set(written.map(treeId)),
    countLeft: () => Promise.resolve(500 - order().length),
  }
}

describe('a page of a list that is written in', () => {
  it.each([
    ['goes on where it ends', 200, true],
    ['begins elsewhere', 230, false],
  ])('says whether the one after it %s', async (_name, from, isJoined) => {
    const pages = new Map([
      [0, rowsOf(run(0, 100))],
      [2, rowsOf(run(from, from + 100))],
    ])
    const page = await readPage(ask({ order: () => run(0, 500), page: 1, pages, written: [3] }))
    expect(numbers(page)).toEqual(run(100, 200))
    expect(page).toMatchObject({ isJoined })
  })

  it('is not joined to a row that was written and has moved: those between are asked for', async () => {
    // Others have taken fifty away, so the first question begins too far on; and there stands number 3.
    const order = [...run(50, 160), 3, ...run(160, 500)]
    const pages = new Map([[0, rowsOf(run(0, 100))]])
    const page = await readPage(ask({ order: () => order, page: 1, pages, written: [3] }))
    expect(numbers(page)).toEqual(run(100, 200))
  })

  it('that stands alone is counted again when something was written meanwhile', async () => {
    let written = run(0, 10)
    const order = (): readonly number[] => run(0, 500).filter((n) => !written.includes(n))
    let asked = 0
    const alone = ask({ order, page: 3, pages: new Map(), written: [] })
    const page = await readPage({
      ...alone,
      written: () => new Set(written.map(treeId)),
      rows: (range) => {
        asked += 1
        if (asked === 1) written = run(0, 25)
        return alone.rows(range)
      },
    })
    expect(numbers(page)[0]).toBe(300)
    expect(asked).toBe(2)
  })
})

describe('a page of a list nobody here writes in', () => {
  const beside = new Map([
    [0, rowsOf(run(0, 100))],
    [2, rowsOf(run(200, 300))],
  ])
  it.each([
    ['has stayed as it was', run(0, 500), 100, false, true],
    ['has a row more above', [900, ...run(0, 500)], 99, true, false],
    ['has a row less above', run(1, 500), 101, true, false],
    ['has a row more in it', [...run(0, 150), 900, ...run(150, 500)], 100, false, false],
    ['ends in it', run(0, 150), 100, false, false],
  ])('says what leads on to it and from it when the list %s', async (...row) => {
    const [, order, first, isApart, isJoined] = row
    const page = await readPage(ask({ order: () => order, page: 1, pages: beside, written: [] }))
    expect(numbers(page)[0]).toBe(first)
    expect(numbers(page).length).toBe(Math.min(100, order.length - 100))
    expect(page).toMatchObject({ isApart, isJoined, hasMore: order.length > 200 })
  })
})

it('a list that others have made shorter keeps the pages this person has written in', async () => {
  let order = run(0, 250)
  let isWritten = false
  const source: RowSource = {
    rows: ({ offset, limit }) =>
      Promise.resolve({
        rows: rowsOf(order.slice(offset, offset + limit)),
        hasMore: offset + limit < order.length,
      }),
    count: () => Promise.resolve(order.length),
    writes: {
      turn: () => 1,
      saw: () => undefined,
      changedSince: () => new Set(isWritten ? [treeId(0)] : []),
      isWriting: () => false,
    },
  }
  const store = createRowStore(source)
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 60; i += 1) await Promise.resolve()
  }
  store.look({ first: 0, end: 10, way: 1 })
  await settle()
  isWritten = true
  order = run(0, 240)
  store.look({ first: 230, end: 240, way: 1 })
  await settle()
  expect(store.seen().rowAt(239)?.id).toBe(treeId(239))
  expect(store.seen().rowAt(0)?.id).toBe(treeId(0))
})
