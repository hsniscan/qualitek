import { describe, expect, it } from 'vitest'
import { fakeRows, tree, treeId } from '../test/grid-fixtures.ts'
import { createRowStore } from './row-store.ts'

const look = (first: number, way: 1 | -1 = 1): { first: number; end: number; way: 1 | -1 } => ({
  first,
  end: first + 20,
  way,
})
const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve()
}

describe('reading the rows', () => {
  it('asks at once, one page at a time, and goes on with the next', async () => {
    const rows = fakeRows({ total: 1_000 })
    const store = createRowStore(rows)
    expect(rows.asked).toEqual([])
    store.look(look(0))
    expect(rows.asked).toEqual([0])
    store.look(look(5))
    store.look(look(10))
    expect(rows.asked).toEqual([0])
    await rows.answer()
    expect(rows.asked).toEqual([0, 100])
    expect(rows.counts()).toBe(1)
    expect(store.seen()).toMatchObject({
      total: 1_000,
      counted: 1_000,
      stale: false,
      failed: false,
    })
    expect(store.seen().rowAt(142)?.id).toBe(treeId(142))
  })

  it('after an answer asks for what is on screen then, never for what was passed', async () => {
    const rows = fakeRows({ total: 100_000 })
    const store = createRowStore(rows)
    store.look(look(0))
    await rows.answer()
    store.look(look(1_000))
    // Still on its way while the person goes on: its answer is kept, the pages between are not asked.
    for (const first of [2_000, 3_000, 40_000]) store.look(look(first))
    expect(rows.waiting()).toBe(1)
    await rows.answer()
    expect(rows.asked).toEqual([0, 100, 1_000, 40_000, 40_100])
    expect(store.seen().rowAt(1_010)?.id).toBe(treeId(1_010))
  })

  it('knows of rows before they are counted, and says that the count could not be read', async () => {
    const rows = fakeRows({ total: 1_000, count: () => null })
    const store = createRowStore(rows)
    store.look(look(0))
    expect(store.seen()).toMatchObject({ total: 0, counted: null })
    await rows.answer()
    // Two pages are read and there is more.
    expect(store.seen()).toMatchObject({ total: 201, counted: false })
  })

  it('believes the list where the count says something else', async () => {
    const less = createRowStore(fakeRows({ total: 30, count: () => 500 }))
    less.look(look(0))
    await (less.source as ReturnType<typeof fakeRows>).answer()
    expect(less.seen().total).toBe(30)
    const more = fakeRows({ total: 1_000, count: () => 50 })
    const store = createRowStore(more)
    store.look(look(0))
    await more.answer()
    expect(store.seen().total).toBeGreaterThan(100)
  })

  it('stops after a failure until it is asked to try again', async () => {
    let isDown = true
    const rows = fakeRows({
      total: 40,
      rows: () => (isDown ? null : { rows: [tree(0)], hasMore: false }),
    })
    const store = createRowStore(rows)
    store.look(look(0))
    await rows.answer()
    expect(store.seen().failed).toBe(true)
    store.look(look(3))
    await settle()
    expect(rows.asked).toEqual([0])
    isDown = false
    store.retry()
    await rows.answer()
    expect(store.seen()).toMatchObject({ failed: false, total: 1 })
  })
})

it('does not read for ever where the list gives one record in two pages', async () => {
  const rows = fakeRows({ total: 1_000, at: (n) => (n % 100 === 0 ? tree(0) : tree(n)) })
  const store = createRowStore(rows)
  store.look(look(90))
  await rows.answer()
  expect(rows.asked.length).toBeLessThan(20)
})

it('goes on reading, however long somebody scrolls', async () => {
  const rows = fakeRows({ total: 5_000 })
  const store = createRowStore(rows)
  for (let first = 0; first < 4_000; first += 200) {
    store.look(look(first))
    await rows.answer()
    expect(store.seen().rowAt(first)?.id).toBe(treeId(first))
  }
})

describe('another list', () => {
  it('leaves the one before at the request that is on its way', async () => {
    const old = fakeRows({ total: 1_000 })
    const before = createRowStore(old)
    before.look(look(0))
    before.leave()
    await old.answer()
    expect(old.asked).toEqual([0])
  })

  it('keeps the rows before on screen until its first ones are there, and begins at its top', async () => {
    const old = fakeRows({ total: 1_000 })
    const before = createRowStore(old)
    before.look(look(500))
    await old.answer()
    const rows = fakeRows({ total: 7, at: (n) => tree(9_000 + n) })
    const store = createRowStore(rows, before.seen())
    store.look(look(500))
    expect(rows.asked).toEqual([0])
    expect(store.seen()).toMatchObject({ stale: true, total: 1_000 })
    expect(store.seen().rowAt(510)?.id).toBe(treeId(510))
    await rows.answer()
    expect(store.seen()).toMatchObject({ stale: false, total: 7 })
    expect(store.seen().rowAt(3)?.id).toBe(treeId(9_003))
  })

  it('is not written over by an answer of the one before', async () => {
    const old = fakeRows({ total: 1_000 })
    const before = createRowStore(old)
    before.look(look(0))
    const rows = fakeRows({ total: 5, at: (n) => tree(9_000 + n) })
    const store = createRowStore(rows, before.seen())
    store.look(look(0))
    await rows.answer()
    await old.answer()
    expect(store.seen().rowAt(0)?.id).toBe(treeId(9_000))
    expect(store.seen().total).toBe(5)
  })
})

it('reads what is on screen again without taking it away, and lets go of the rest', async () => {
  let added = 0
  const rows = fakeRows({
    total: 1_000,
    at: (n) => (n < added ? tree(5_000 + n) : tree(n - added)),
  })
  const store = createRowStore(rows)
  store.look(look(0))
  await rows.answer()
  store.look(look(300))
  await rows.answer()
  added = 1
  store.refresh()
  expect(store.seen().rowAt(310)?.id).toBe(treeId(310))
  expect(store.seen().rowAt(10)).toBeUndefined()
  await rows.answer()
  expect(store.seen().rowAt(310)?.id).toBe(treeId(309))
  expect(store.seen().placeOf(treeId(310))).toBe(311)
  expect(rows.counts()).toBe(2)
})
