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
    ...{ page, pages, shift: NO_SHIFT, old: new Set<number>(), way: 1 },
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
    ['has stayed as it was', run(0, 500), run(100, 200), [0, 2]],
    ['has a row more above', [900, ...run(0, 500)], run(100, 200), [0, 2]],
    ['has fifty more above', [...run(900, 950), ...run(0, 500)], run(100, 200), [0, 2]],
    ['has a row less above', run(1, 500), run(100, 200), [0, 2]],
    ['has fifty less above', run(50, 500), run(100, 200), [0, 2]],
    [
      'has a row more in it',
      [...run(0, 150), 900, ...run(150, 500)],
      [...run(100, 150), 900, ...run(150, 199)],
      [0],
    ],
    ['ends in it', run(0, 150), run(100, 150), [0]],
    [
      'has a row more at its edge',
      [...run(0, 100), 900, ...run(100, 500)],
      [900, ...run(100, 199)],
      [0],
    ],
  ])('goes on from the page they come from when the list %s', async (...row) => {
    const [, order, trees, besides] = row
    const page = await readPage(ask({ order: () => order, page: 1, pages: beside, written: [] }))
    expect(numbers(page)).toEqual(trees)
    expect(page).toMatchObject({
      ...{ beside: besides, isJoined: besides.includes(2) },
      hasMore: order.length > 200,
    })
  })

  /** Somebody has written what the list is ordered by: one row stands elsewhere, the rest closes up. */
  const carried = (n: number, to: number): readonly number[] =>
    run(0, 500)
      .filter((one) => one !== n)
      .toSpliced(to, 0, n)
  it.each([
    ['the last row before it has gone up', carried(99, 40)],
    ['the last row before it has gone down, into it', carried(99, 130)],
    ['the one before that has gone up', carried(98, 40)],
    ['the last row before it is there no more', run(0, 500).filter((n) => n !== 99)],
  ])('is not said to stand beside the page before when %s', async (_name, order) => {
    const page = await readPage(ask({ order: () => order, page: 1, pages: beside, written: [] }))
    expect(page).toMatchObject({ beside: [2] })
    expect(numbers(page)[0]).toBe(100)
  })

  it('goes on before the page they come from when they go up', async () => {
    const order = [900, 901, ...run(0, 50), ...run(51, 500)]
    const asked = ask({ order: () => order, page: 1, pages: beside, written: [] })
    const page = await readPage({ ...asked, way: -1 })
    expect(numbers(page)).toEqual(run(100, 200))
    expect(page).toMatchObject({ beside: [0, 2], isMoved: true })
  })

  it('is put beside the one they come from, where the two are no longer a hundred rows apart', async () => {
    const order = [...run(0, 150), 900, ...run(150, 500)]
    const asked = ask({ order: () => order, page: 1, pages: beside, written: [] })
    const up = await readPage({ ...asked, way: -1 })
    expect(numbers(up)).toEqual([...run(101, 150), 900, ...run(150, 200)])
    expect(up).toMatchObject({ beside: [2], isJoined: true, isApart: true })
    const down = await readPage(asked)
    expect(numbers(down)).toEqual([...run(100, 150), 900, ...run(150, 199)])
    expect(down).toMatchObject({ beside: [0], isJoined: false, isApart: false })
  })

  it('by how much another page had moved says nothing where neither is near by', async () => {
    const order = [...run(1_000, 1_400), ...run(0, 500)]
    const asked = ask({ order: () => order, page: 1, pages: beside, written: [] })
    const page = await readPage({ ...asked, shift: { left: -5, written: 0 } })
    expect(numbers(page)).toEqual(run(1_100, 1_200))
    expect(page).toMatchObject({ beside: [], shift: { left: 0 } })
  })

  it('stands where the server has it when neither is near by: nothing leads on to it', async () => {
    const order = [...run(1_000, 1_400), ...run(0, 500)]
    let questions = 0
    const onAsk = (): void => void (questions += 1)
    const page = await readPage(
      ask({ order: () => order, page: 1, pages: beside, written: [], onAsk }),
    )
    expect(numbers(page)).toEqual(run(1_100, 1_200))
    expect(page).toMatchObject({ beside: [], isApart: true, isJoined: false })
    expect(questions).toBe(3)
  })

  it('the first one begins where the list does, whatever stands under it', async () => {
    const order = [900, ...run(0, 500)]
    const pages = new Map([[1, rowsOf(run(100, 200))]])
    const asked = ask({ order: () => order, page: 0, pages, written: [] })
    const page = await readPage({ ...asked, way: -1 })
    expect(numbers(page)).toEqual([900, ...run(0, 99)])
    expect(page).toMatchObject({ beside: [], isJoined: false })
  })
})

describe('what somebody has written says nothing of the rows beside it', () => {
  it.each([
    ['has stayed where it was', run(0, 500), [0]],
    ['has left', run(0, 500).filter((n) => n !== 99), [0]],
    ['stands elsewhere', [...run(0, 40), 99, ...run(40, 99), ...run(100, 500)], [0]],
    [
      'has left, and so has the one before it, by others',
      run(0, 500).filter((n) => n < 98 || n > 99),
      [],
    ],
    ['has left, and others have put one in', [...run(0, 99), 900, ...run(100, 500)], [0]],
  ])('the last row before the page %s', async (_name, order, besides) => {
    const pages = new Map([[0, rowsOf(run(0, 100))]])
    const page = await readPage(ask({ order: () => order, page: 1, pages, written: [99] }))
    expect(numbers(page)[0]).toBe(order.includes(900) ? 900 : 100)
    expect(page).toMatchObject({ beside: besides })
  })

  it('where all of them were written, they stand as they stood or nothing is said', async () => {
    const pages = new Map([[0, rowsOf(run(0, 100))]])
    const one = { page: 1, pages, written: run(0, 100) }
    const same = await readPage(ask({ ...one, order: () => run(0, 500) }))
    expect([numbers(same)[0], same]).toMatchObject([100, { beside: [0] }])
    const gone = await readPage(ask({ ...one, order: () => run(100, 500) }))
    expect([numbers(gone)[0], gone]).toMatchObject([100, { beside: [] }])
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
