import { describe, expect, it } from 'vitest'
import { fakeRows, tree, treeId, type FakeRows } from '../test/grid-fixtures.ts'
import { createRowStore, type RowStore } from './row-store.ts'
import type { GridRow, RowSource } from './types.ts'

// A list somebody writes in (decision 0024, section 4): the trees that have no note yet. One that gets a
// note leaves the list at the server and stays where it is on screen.

interface Written {
  readonly rows: FakeRows
  readonly source: RowSource
  readonly store: RowStore
  /** This person writes a note. */
  readonly write: (...ns: readonly number[]) => void
  /** Somebody else does. */
  readonly byOther: (...ns: readonly number[]) => void
  readonly byOtherAtTop: (n: number) => void
  readonly look: (first: number) => Promise<void>
  readonly idsAt: (first: number, count: number) => readonly (string | undefined)[]
  readonly told: (readonly [ids: number, turn: number])[]
  /** What happens between the question for a page and its answer. */
  during: (() => void) | null
  isWriting: boolean
  /** The rows that were typed under the list. */
  under: readonly GridRow[]
}

function listOf(total: number): Written {
  let left = Array.from({ length: total }, (_, n) => n)
  let turn = 0
  let saved: readonly (readonly [string, number])[] = []
  const told: (readonly [number, number])[] = []
  const rows = fakeRows({
    total,
    rows: (offset, limit) => {
      // At the server a write may come just before the list that was asked for.
      const { during } = all
      all.during = null
      during?.()
      return {
        rows: left.slice(offset, offset + limit).map((n) => tree(n, { height: heightOf(n) })),
        hasMore: offset + limit < left.length,
      }
    },
    count: () => left.length,
  })
  const heights = new Map<number, number>()
  const heightOf = (n: number): number => heights.get(n) ?? 1
  const leave = (ns: readonly number[]): void => {
    left = left.filter((n) => !ns.includes(n))
  }
  const source: RowSource = {
    rows: rows.rows,
    count: rows.count,
    writes: {
      turn: () => (turn += 1),
      saw: (some, at) => told.push([some.length, at]),
      changedSince: (at) => new Set(saved.flatMap(([id, when]) => (when > at ? [id] : []))),
      isWriting: () => all.isWriting,
      newRows: () => all.under,
    },
  }
  const store = createRowStore(source)
  const all: Written = {
    ...{ rows, source, store, told, during: null, isWriting: false, under: [] },
    write: (...ns) => {
      leave(ns)
      turn += 1
      saved = [...saved, ...ns.map((n) => [treeId(n), turn] as const)]
    },
    byOther: (...ns) => {
      leave(ns)
      for (const n of left) heights.set(n, 2)
    },
    byOtherAtTop: (n) => {
      left = [n, ...left]
    },
    look: async (first) => {
      store.look({ first, end: first + 20, way: 1 })
      await rows.answer()
    },
    idsAt: (first, count) =>
      Array.from({ length: count }, (_, i) => store.seen().rowAt(first + i)?.id),
  }
  return all
}
const ids = (first: number, count: number): readonly string[] =>
  Array.from({ length: count }, (_, i) => treeId(first + i))
const heightAt = ({ store }: Written, row: number): unknown =>
  (store.seen().rowAt(row) as GridRow).values['height']

describe('a list that is written in', () => {
  it('goes on with the row after the last one: none is passed over, to the end', async () => {
    const list = listOf(450)
    await list.look(0)
    // fifty of the first page, then some of the second, as somebody does who fills in a column
    list.write(...Array.from({ length: 50 }, (_, n) => n))
    await list.look(100)
    list.write(...Array.from({ length: 30 }, (_, n) => 110 + n))
    for (const first of [200, 300, 400, 430]) await list.look(first)
    expect(list.idsAt(0, 450)).toEqual(ids(0, 450))
    expect(list.store.seen()).toMatchObject({ total: 450, isMoved: false })
  })

  it('also when a row is written while the next page is on its way', async () => {
    const list = listOf(450)
    await list.look(0)
    list.write(3)
    // page 1 was read ahead; this is what happens as page 2 is asked for
    list.during = () => {
      list.write(4, 5, 6)
    }
    await list.look(180)
    for (const first of [280, 380, 430]) await list.look(first)
    expect(list.idsAt(0, 450)).toEqual(ids(0, 450))
  })

  it('in the middle of the list no row is missing between two pages', async () => {
    const list = listOf(1_000)
    await list.look(0)
    list.write(1, 2, 3)
    for (const first of [500, 400, 300, 480]) await list.look(first)
    const shown = list.idsAt(300, 280)
    expect(new Set(shown).size).toBe(280)
    const from = Number(shown[0]?.slice('tree-'.length))
    expect(shown).toEqual(ids(from, 280))
  })

  it('stays as it is when more rows were written than the server gives at a time, and goes on', async () => {
    const list = listOf(1_000)
    await list.look(0)
    await list.look(100)
    list.write(...Array.from({ length: 201 }, (_, n) => n))
    await list.look(300)
    // Read anew it would have moved away under whoever writes in it.
    expect(list.idsAt(0, 200)).toEqual(ids(0, 200))
    expect(list.idsAt(300, 100)).toEqual(ids(300, 100))
    expect(list.store.seen().total).toBe(1_000)
  })

  it('that is read again while a cell is open has its new values, and every row where it was', async () => {
    const list = listOf(300)
    await list.look(0)
    list.isWriting = true
    list.write(4)
    list.byOther(7)
    list.store.renew()
    await list.rows.answer()
    expect(list.idsAt(0, 20)).toEqual(ids(0, 20))
    expect([heightAt(list, 3), heightAt(list, 4)]).toEqual([2, 1])
    expect(list.store.seen()).toMatchObject({ isMoved: true, total: 300 })
    // Asked for: it is as the server has it.
    list.store.refresh()
    await list.rows.answer()
    expect(list.idsAt(0, 7)).toEqual([0, 1, 2, 3, 5, 6, 8].map(treeId))
    expect(list.store.seen()).toMatchObject({ isMoved: false, total: 298 })
  })

  it('says that it has moved only when others have moved it', async () => {
    const own = listOf(300)
    await own.look(0)
    own.write(0, 4, 90)
    own.store.renew()
    await own.rows.answer()
    expect(own.store.seen().isMoved).toBe(false)
    const other = listOf(300)
    await other.look(0)
    other.write(4)
    other.byOtherAtTop(5_000)
    other.store.renew()
    await other.rows.answer()
    expect(other.store.seen().isMoved).toBe(true)
    expect(other.idsAt(0, 20)).toEqual(ids(0, 20))
  })

  it('says that it has moved when a record is there that this person may have brought back, and is not on screen', async () => {
    const list = listOf(20)
    await list.look(0)
    // The answer was lost: that it was written is all that is known of it.
    list.write(5_000)
    list.store.renew()
    await list.rows.answer()
    expect(list.store.seen().isMoved).toBe(false)
    list.byOtherAtTop(5_000)
    list.store.renew()
    await list.rows.answer()
    expect(list.store.seen().isMoved).toBe(true)
    expect(list.idsAt(0, 20)).toEqual(ids(0, 20))
    list.store.refresh()
    await list.rows.answer()
    expect(list.idsAt(0, 2)).toEqual([treeId(5_000), treeId(0)])
    expect(list.store.seen().isMoved).toBe(false)
  })

  it('does not say so of what this person has written, where it stands in the list or under it', async () => {
    const list = listOf(20)
    await list.look(0)
    // in the list, and still in it at the server
    list.write(3)
    list.byOtherAtTop(3)
    // under the list, and now in it as well
    list.write(5_000)
    list.byOtherAtTop(5_000)
    list.under = [{ ...tree(5_000), isNew: 'saved' }]
    list.store.renew()
    await list.rows.answer()
    expect(list.idsAt(0, 20)).toEqual(ids(0, 20))
    expect(list.store.seen().isMoved).toBe(false)
  })

  it('that nobody has written in is read again as any other', async () => {
    const list = listOf(300)
    await list.look(0)
    list.byOther(7)
    list.store.renew()
    await list.rows.answer()
    expect(list.idsAt(6, 2)).toEqual([treeId(6), treeId(8)])
    expect(list.store.seen()).toMatchObject({ isMoved: false, total: 299 })
  })

  it('tells of every row that is read, and when it was asked for', async () => {
    const list = listOf(150)
    await list.look(0)
    await list.look(100)
    expect(list.told.map(([rows]) => rows)).toEqual([100, 50])
    expect(list.told[1]?.[1]).toBeGreaterThan(list.told[0]?.[1] ?? 0)
  })
})
