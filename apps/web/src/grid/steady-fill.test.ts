import { describe, expect, it } from 'vitest'
import { tree, treeId } from '../test/grid-fixtures.ts'
import { createRowStore, type RowStore } from './row-store.ts'
import type { GridRow, RowPage, RowSource } from './types.ts'

// Somebody fills in a column of a filtered list ("those without a day"), row after row, while the network
// is slow (decision 0024, section 4). Whatever comes late, every row comes under their hands once.

interface List {
  readonly store: RowStore
  /** Of the rows of the list as it was opened. */
  readonly asked: readonly { readonly offset: number; readonly limit: number }[]
  /** The person writes into the tree; the server has it a little later (`arrive`). */
  readonly write: (n: number) => void
  readonly arrive: (most?: number) => void
  /** The longest waiting question is answered; false: none waits. */
  readonly answer: () => Promise<boolean>
  readonly answerAll: () => Promise<void>
  readonly idAt: (row: number) => string | undefined
  /** Rows are typed under it and are records by now, the last ones of the list at the server. */
  readonly add: (numbers: readonly number[]) => void
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 12; i += 1) await Promise.resolve()
}

/** `leaves`: whether a tree that was written goes from the list. `isEarly`: read when asked, not when answered. */
function listOf(
  total: number,
  leaves: (n: number) => boolean,
  isEarly = (): boolean => false,
): List {
  let order = Array.from({ length: total }, (_, n) => n)
  let turn = 0
  let onTheWay: readonly number[] = []
  const written: (readonly [id: string, turn: number])[] = []
  let added: readonly GridRow[] = []
  const asked: { offset: number; limit: number }[] = []
  const held: (() => void)[] = []
  const pageOf = (offset: number, limit: number): RowPage => ({
    rows: order.slice(offset, offset + limit).map((n) => tree(n)),
    hasMore: offset + limit < order.length,
  })
  const source: RowSource = {
    rows: ({ offset, limit }) => {
      asked.push({ offset, limit })
      const early = isEarly() ? pageOf(offset, limit) : null
      return new Promise((resolve) => {
        held.push(() => {
          resolve(early ?? pageOf(offset, limit))
        })
      })
    },
    count: () => Promise.resolve(order.length),
    writes: {
      turn: () => (turn += 1),
      saw: () => undefined,
      changedSince: (at) => new Set(written.flatMap(([id, when]) => (when > at ? [id] : []))),
      isWriting: () => onTheWay.length > 0,
      newRows: () => added,
    },
  }
  const store = createRowStore(source)
  const answer = async (): Promise<boolean> => {
    await settle()
    const next = held.shift()
    next?.()
    await settle()
    return next !== undefined
  }
  return {
    ...{ store, asked, answer },
    add: (numbers) => {
      turn += 1
      for (const n of numbers) written.push([treeId(n), turn])
      order = [...order, ...numbers]
      added = numbers.map((n) => ({ ...tree(n), isNew: 'saved' }))
    },
    write: (n) => {
      turn += 1
      written.push([treeId(n), turn])
      onTheWay = [...onTheWay, n]
    },
    arrive: (most = Infinity) => {
      const there = new Set(onTheWay.slice(0, most))
      onTheWay = onTheWay.slice(there.size)
      order = order.filter((n) => !there.has(n) || !leaves(n))
    },
    answerAll: async () => {
      for (let i = 0; i < 100 && (await answer()); i += 1);
    },
    idAt: (row) => store.seen().rowAt(row)?.id,
  }
}

const numberOf = (id: string): number => Number(id.slice('tree-'.length))

/** The same numbers with every run of the test. */
function dice(seed: number): (sides: number) => number {
  let state = seed + 1
  return (sides) => {
    state = (state * 48_271) % 2_147_483_647
    return state % sides
  }
}

/** Goes down the list and writes into every row that is there; returns them in the order they came. */
async function fill(
  list: List,
  total: number,
  step: () => { writes: number; isAnswered: boolean },
): Promise<readonly string[]> {
  const { store } = list
  const came: string[] = []
  let idle = 0
  while (came.length < total && idle < 50) {
    const { writes, isAnswered } = step()
    let done = 0
    for (; done < writes; done += 1) {
      store.look({ first: Math.max(0, came.length - 10), end: came.length + 10, way: 1 })
      const id = list.idAt(came.length)
      if (id === undefined) break
      came.push(id)
      list.write(numberOf(id))
    }
    list.arrive(isAnswered ? undefined : 2)
    const isMoved = isAnswered && (await list.answer())
    if (done > 0 || isMoved) idle = 0
    else if (isAnswered) idle += 1
  }
  return came
}
const ids = (first: number, count: number): readonly string[] =>
  Array.from({ length: count }, (_, i) => treeId(first + i))

describe('a list that is filled in from its first row to its last', () => {
  it('and has rows typed under it: those do not hide how many have left', async () => {
    const list = listOf(700, () => true)
    list.store.look({ first: 0, end: 10, way: 1 })
    await list.answerAll()
    for (let n = 0; n < 10; n += 1) list.write(n)
    list.arrive()
    list.add(Array.from({ length: 20 }, (_, i) => 9_000 + i))
    // Far on, where nothing beside it was read.
    list.store.look({ first: 500, end: 510, way: 1 })
    await list.answerAll()
    expect(list.idAt(500)).toBe(treeId(500))
  })

  it('more than two hundred rows without a stop: none is passed over, and none moves away', async () => {
    const list = listOf(700, () => true)
    const came = await fill(list, 700, () => ({ writes: 4, isAnswered: true }))
    expect(came).toEqual(ids(0, 700))
    // Where the person is, and what they have written, stand where they stood.
    expect(list.idAt(699)).toBe(treeId(699))
    expect(list.store.seen()).toMatchObject({ total: 700, failed: false })
  })

  it.each([
    ['all that is written leaves it', () => true],
    ['nothing does: there is no filter', () => false],
    ['some of it does', (n: number) => n % 3 !== 0],
  ])('however late the answers come, when %s', async (_name, leaves) => {
    for (let seed = 0; seed < 60; seed += 1) {
      const roll = dice(seed)
      const list = listOf(620, leaves, () => roll(2) === 0)
      const came = await fill(list, 620, () => ({ writes: roll(9), isAnswered: roll(3) === 0 }))
      expect([seed, came]).toEqual([seed, ids(0, 620)])
    }
  })

  it('a page costs one question also when hundreds of rows were written and have stayed', async () => {
    const list = listOf(2_000, () => false)
    await fill(list, 900, () => ({ writes: 5, isAnswered: true }))
    expect(list.asked.length).toBeLessThan(16)
  })
})

describe('a list that was written in and is looked at elsewhere', () => {
  const look = async (list: List, first: number, way: 1 | -1 = 1): Promise<void> => {
    list.store.look({ first, end: first + 20, way })
    await list.answerAll()
  }

  it.each([
    ['stay in it', () => false],
    ['leave it', () => true],
  ])(
    'has as many rows as it had, from the last one up too: rows that %s',
    async (_name, leaves) => {
      const list = listOf(1_000, leaves)
      await look(list, 0)
      for (const n of [3, 4, 5, 6, 7]) list.write(n)
      list.arrive()
      await look(list, 980)
      expect(list.store.seen().total).toBe(1_000)
      expect(list.idAt(999)).toBe(treeId(999))
      const places = ids(980, 20)
      expect(places.map((_, at) => list.idAt(980 + at))).toEqual(places)
      for (let first = 960; first >= 0; first -= 60) await look(list, first, -1)
      const all = Array.from({ length: 1_000 }, (_, row) => list.idAt(row))
      expect(all).toEqual(ids(0, 1_000))
    },
  )

  it('goes up without a gap, though more was written since the rows under it were read', async () => {
    const list = listOf(1_000, (n) => n % 2 === 0)
    await look(list, 0)
    for (let n = 0; n < 10; n += 1) list.write(n)
    list.arrive()
    await look(list, 700)
    for (let n = 700; n < 730; n += 1) list.write(n)
    list.arrive()
    for (let first = 660; first >= 100; first -= 60) await look(list, first, -1)
    const shown = Array.from({ length: 700 }, (_, at) => list.idAt(100 + at))
    expect(shown).toEqual(ids(100, 700))
  })

  it('says that it could not be read when it cannot be told where a page begins', async () => {
    // A server whose rows are others each time: nothing joins what is on screen.
    let made = 10_000
    let isWritten = false
    const source: RowSource = {
      rows: ({ limit }) =>
        Promise.resolve({
          rows: Array.from({ length: limit }, () => tree((made += 1))),
          hasMore: true,
        }),
      count: () => Promise.resolve(5_000),
      writes: {
        turn: () => 0,
        saw: () => undefined,
        changedSince: () => new Set(isWritten ? ['tree-1'] : []),
        isWriting: () => false,
      },
    }
    const store = createRowStore(source)
    store.look({ first: 0, end: 20, way: 1 })
    await settle()
    store.look({ first: 500, end: 520, way: -1 })
    for (let i = 0; i < 4; i += 1) await settle()
    isWritten = true
    store.look({ first: 590, end: 610, way: 1 })
    for (let i = 0; i < 40; i += 1) await settle()
    expect(store.seen().failed).toBe(true)
    expect(store.seen().rowAt(600)).toBeUndefined()
  })
})
