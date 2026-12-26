import { describe, expect, it, vi } from 'vitest'
import { fakeRows, tree, treeId, type FakeRows } from '../test/grid-fixtures.ts'
import { createRowStore } from './row-store.ts'
import type { GridRow } from './types.ts'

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

  it('that cannot be read does not leave the rows before under its question', async () => {
    const old = fakeRows({ total: 1_000 })
    const before = createRowStore(old)
    before.look(look(0))
    await old.answer()
    let isDown = true
    const rows = fakeRows({ total: 7, at: (n) => tree(9_000 + n) })
    const store = createRowStore(
      {
        rows: (range) => (isDown ? Promise.resolve(null) : rows.rows(range)),
        count: () => Promise.resolve(isDown ? null : 7),
      },
      before.seen(),
    )
    store.look(look(0))
    await settle()
    const empty = { stale: false, failed: true, total: 0, counted: false, readAt: null }
    expect(store.seen()).toMatchObject(empty)
    expect(store.seen().rowAt(0)).toBeUndefined()
    // Another question has nothing to leave on screen: its table is being read, and not blank.
    const next = createRowStore(fakeRows({ total: 5 }), store.seen())
    expect(next.seen()).toMatchObject({ stale: false, failed: false, counted: null })
    // Nor do they come back while it is asked again.
    isDown = false
    store.retry()
    expect(store.seen()).toMatchObject({ stale: false, failed: false })
    expect(store.seen().rowAt(0)).toBeUndefined()
    await rows.answer()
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

describe('what is asked for again', () => {
  /** A list whose records change without moving. */
  const changing = (): { readonly rows: FakeRows; readonly write: (version: number) => void } => {
    let version = 1
    const rows = fakeRows({ total: 1_000, at: (n) => ({ ...tree(n), version }) })
    return {
      rows,
      write: (next) => {
        version = next
      },
    }
  }

  it('is read from the server and not taken from memory, also where no row has moved', async () => {
    const { rows, write } = changing()
    const store = createRowStore(rows)
    store.look(look(0))
    await rows.answer()
    write(2)
    store.refresh()
    expect(store.seen().rowAt(5)?.version).toBe(1)
    await rows.answer()
    expect(store.seen().rowAt(5)?.version).toBe(2)
  })

  it('is not answered by a page that was on its way before', async () => {
    const versions = [1, 2, 2, 2]
    const answers: (() => void)[] = []
    const store = createRowStore({
      rows: ({ offset }) =>
        new Promise((resolve) => {
          const version = versions[answers.length] ?? 2
          answers.push(() => {
            const page = Array.from({ length: 100 }, (_, i) => ({ ...tree(offset + i), version }))
            resolve({ rows: page, hasMore: true })
          })
        }),
      count: () => Promise.resolve(1_000),
    })
    store.look(look(0))
    await settle()
    store.refresh()
    // The old answer comes only now: it is not written, and the page is asked for again.
    answers[0]?.()
    await settle()
    expect(store.seen().rowAt(5)).toBeUndefined()
    expect(answers).toHaveLength(2)
    answers[1]?.()
    await settle()
    expect(store.seen().rowAt(5)?.version).toBe(2)
  })

  it('has the count that was asked for last, whichever answer comes last', async () => {
    const answers: ((n: number) => void)[] = []
    const rows = fakeRows({ total: 5_000 })
    const store = createRowStore({
      rows: rows.rows,
      count: () =>
        new Promise((resolve) => {
          answers.push(resolve)
        }),
    })
    store.look(look(0))
    await rows.answer()
    store.refresh()
    await rows.answer()
    answers[1]?.(700)
    await settle()
    answers[0]?.(1_000)
    await settle()
    expect(store.seen().counted).toBe(700)
  })

  it('is asked for also after a failure', async () => {
    let isDown = true
    const rows = fakeRows({
      total: 40,
      rows: () => (isDown ? null : { rows: [tree(0)], hasMore: false }),
    })
    const store = createRowStore(rows)
    store.look(look(0))
    await rows.answer()
    isDown = false
    store.refresh()
    await rows.answer()
    expect(store.seen()).toMatchObject({ failed: false, total: 1 })
  })
})

describe('a refresh', () => {
  const opened = async (): Promise<{
    readonly store: ReturnType<typeof createRowStore>
    readonly rows: FakeRows
    readonly fall: () => void
  }> => {
    let isDown = false
    const rows = fakeRows({
      total: 100,
      count: () => (isDown ? null : 100),
      ...{ at: (n) => tree(n) },
    })
    const source = {
      count: rows.count,
      rows: (range: Parameters<typeof rows.rows>[0]) =>
        isDown ? Promise.resolve(null) : rows.rows(range),
    }
    const store = createRowStore(source)
    store.look(look(0))
    await rows.answer()
    return {
      ...{ store, rows },
      fall: () => {
        isDown = true
      },
    }
  }

  it('that fails leaves the rows, their number and the time they were read', async () => {
    const { store, fall } = await opened()
    const { readAt } = store.seen()
    expect(readAt).not.toBeNull()
    fall()
    store.refresh()
    await settle()
    expect(store.seen()).toMatchObject({ failed: true, old: true, counted: 100, readAt })
    expect(store.seen().rowAt(5)?.id).toBe(treeId(5))
  })

  // The number says how long the list is; that a page goes on says only that there is more.
  it.each([
    ['before', ['count', 'rows']],
    ['after', ['rows', 'count']],
  ] as const)('has the new number when it comes %s the rows', async (_when, order) => {
    let length = 100
    const counts: ((n: number) => void)[] = []
    const rows = fakeRows({
      ...{ total: 100, length: () => length },
      count: () =>
        new Promise((resolve) => {
          counts.push(resolve)
        }),
    })
    const store = createRowStore(rows)
    store.look(look(0))
    await rows.answer()
    counts.shift()?.(100)
    await settle()
    // Whoever goes up is not shown what is under them: no page says where the list ends.
    store.look(look(60, -1))
    length = 150
    store.refresh()
    for (const one of order) {
      if (one === 'rows') await rows.answer()
      else counts.shift()?.(150)
      await settle()
    }
    expect(store.seen()).toMatchObject({ total: 150, counted: 150 })
  })

  it('says that it is another one when a record has come back that it does not have, until it is read again', async () => {
    let turn = 0
    let returned: readonly { readonly id: string; readonly at: number }[] = []
    let tell = (): void => undefined
    const rows = fakeRows({ total: 100 })
    const store = createRowStore({
      ...rows,
      writes: {
        turn: () => (turn += 1),
        returnedSince: (since) => returned.filter(({ at }) => at > since).map(({ id }) => id),
        subscribe: (listener) => {
          tell = listener
          return () => undefined
        },
        ...{ saw: () => undefined, changedSince: () => new Set(), isWriting: () => false },
      },
    })
    store.subscribe(() => undefined)
    store.look(look(0))
    await rows.answer()
    const before = store.seen()
    expect(before.isMoved).toBe(false)
    // one that is on screen, as it was deleted since the list was read
    returned = [{ id: treeId(3), at: (turn += 1) }]
    tell()
    expect(store.seen()).toBe(before)
    returned = [...returned, { id: 'elsewhere', at: (turn += 1) }]
    tell()
    const now = store.seen()
    expect(now.isMoved).toBe(true)
    expect(store.seen()).toBe(now)
    store.refresh()
    await rows.answer()
    expect(store.seen().isMoved).toBe(false)
  })

  /** Three records are opened under a list of 100, and it is read again. */
  async function withAdded(): Promise<{
    readonly store: ReturnType<typeof createRowStore>
    readonly rows: FakeRows
    readonly counts: ((n: number | null) => void)[]
    /** How many there are in all, as it is said under the table: each time it is another number. */
    readonly said: readonly number[]
  }> {
    let [length, turn] = [100, 0]
    let opened: readonly { readonly row: GridRow; readonly at: number }[] = []
    const counts: ((n: number | null) => void)[] = []
    const rows = fakeRows({
      ...{ total: 100, length: () => length },
      count: () =>
        new Promise((resolve) => {
          counts.push(resolve)
        }),
    })
    const store = createRowStore({
      ...rows,
      writes: {
        turn: () => (turn += 1),
        newRows: (since) => opened.filter(({ at }) => at > since).map(({ row }) => row),
        ...{ saw: () => undefined, changedSince: () => new Set(), isWriting: () => false },
      },
    })
    store.look(look(60, -1))
    await rows.answer()
    counts.shift()?.(100)
    await settle()
    turn += 1
    opened = [500, 501, 502].map((n) => ({ row: { ...tree(n), isNew: 'saved' }, at: turn }))
    length = 103
    const said: number[] = []
    // Drawn once all of an answer is taken in.
    store.subscribe(() => {
      queueMicrotask(() => {
        const { inList, newRows } = store.seen()
        const n = inList.total + newRows.length
        if (said.at(-1) !== n) said.push(n)
      })
    })
    store.refresh()
    await settle()
    return { store, rows, counts, said }
  }

  it.each([
    ['before', ['count', 'rows']],
    ['after', ['rows', 'count']],
  ] as const)(
    'goes on saying how many there are when those under the list go into it (the count %s the rows)',
    async (_when, order) => {
      const { store, rows, counts, said } = await withAdded()
      for (const one of order) {
        if (one === 'rows') await rows.answer()
        else counts.shift()?.(103)
        await settle()
      }
      expect(store.seen()).toMatchObject({ total: 103, counted: 103, newRows: [] })
      expect(said).toEqual([103])
    },
  )

  it('says so too when it could not be counted again', async () => {
    const { store, rows, counts, said } = await withAdded()
    await rows.answer()
    counts.shift()?.(null)
    await settle()
    expect(store.seen()).toMatchObject({ total: 103, counted: 103, newRows: [] })
    expect(said).toEqual([103])
  })

  it('says when what is on screen was asked for, not when the answer came', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000)
    const { store, rows } = await opened()
    expect(store.seen()).toMatchObject({ readAt: 1_000, old: false })
    now.mockReturnValue(2_000)
    store.refresh()
    now.mockReturnValue(3_000)
    expect(store.seen().readAt).toBe(1_000)
    await rows.answer()
    expect(store.seen()).toMatchObject({ readAt: 2_000, old: false })
    now.mockRestore()
  })
})

it('takes a source that throws for one that could not be read, and tries again when told to', async () => {
  let isDown = true
  const store = createRowStore({
    rows: () =>
      isDown
        ? Promise.reject(new Error('down'))
        : Promise.resolve({ rows: [tree(0)], hasMore: false }),
    count: () => (isDown ? Promise.reject(new Error('down')) : Promise.resolve(1)),
  })
  store.look(look(0))
  await settle()
  expect(store.seen()).toMatchObject({ failed: true, counted: false })
  isDown = false
  store.retry()
  await settle()
  expect(store.seen()).toMatchObject({ failed: false, counted: 1, total: 1 })
})

describe('a list that became much shorter', () => {
  it('is counted again, not gone back through page by page', async () => {
    let total = 30_000
    const rows = fakeRows({
      total,
      rows: (offset, limit) => ({
        rows: Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) =>
          tree(offset + i),
        ),
        hasMore: offset + limit < total,
      }),
      count: () => total,
    })
    const store = createRowStore(rows)
    store.look(look(0))
    await rows.answer()
    total = 2_000
    store.look(look(25_000))
    await rows.answer()
    expect(store.seen().total).toBe(2_000)
    expect(rows.asked).toEqual([0, 100, 25_000])
    // The table scrolls back to where the list now ends.
    store.look(look(1_980))
    await rows.answer()
    expect(store.seen().rowAt(1_990)?.id).toBe(treeId(1_990))
    expect(rows.asked).toHaveLength(4)
  })

  /** A list some of whose rows were deleted while somebody scrolled: `left` says which are there now. */
  const shrinking = (): {
    readonly rows: FakeRows
    readonly keep: (test: (n: number) => boolean) => void
    readonly idAt: (row: number) => string | undefined
  } => {
    let left = Array.from({ length: 1_000 }, (_, n) => n)
    const rows = fakeRows({
      total: 1_000,
      rows: (offset, limit) => ({
        rows: left.slice(offset, offset + limit).map((n) => tree(n)),
        hasMore: offset + limit < left.length,
      }),
      count: () => left.length,
    })
    return {
      rows,
      keep: (test) => {
        left = left.filter(test)
      },
      idAt: (row) => (left[row] === undefined ? undefined : treeId(left[row])),
    }
  }

  it('says how many there are, and keeps no row that is gone', async () => {
    const { rows, keep, idAt } = shrinking()
    const store = createRowStore(rows)
    store.look(look(550))
    await rows.answer()
    store.look(look(550))
    await rows.answer()
    expect(store.seen().rowAt(560)?.id).toBe(treeId(560))
    keep((n) => n % 2 === 0)
    store.look(look(980))
    await rows.answer()
    expect(store.seen()).toMatchObject({ total: 500, counted: 500 })
    // where the table scrolls back to, and where the person was before
    for (const first of [480, 0, 300]) {
      store.look(look(first))
      await rows.answer()
      for (let row = first; row < first + 20; row += 1)
        expect(store.seen().rowAt(row)?.id).toBe(idAt(row))
    }
    expect(store.seen().total).toBe(500)
    expect([500, 552, 560, 650].map((row) => store.seen().rowAt(row))).toEqual(
      Array(4).fill(undefined),
    )
  })

  it('lets go of what was read before also where a page tells that the list ends in it', async () => {
    const { rows, keep, idAt } = shrinking()
    const store = createRowStore(rows)
    for (const first of [0, 350, 750]) {
      store.look(look(first))
      await rows.answer()
    }
    keep((n) => n >= 440)
    store.look(look(510))
    await rows.answer()
    expect(store.seen().total).toBe(560)
    // not even while it is read again
    expect([5, 355, 755].map((row) => store.seen().rowAt(row))).toEqual(Array(3).fill(undefined))
    for (const first of [350, 0]) {
      store.look(look(first))
      await rows.answer()
      expect(store.seen().rowAt(first + 5)?.id).toBe(idAt(first + 5))
    }
    expect(store.seen().rowAt(755)).toBeUndefined()
  })

  it('ends before the empty page where it cannot be counted, or is counted wrong', async () => {
    for (const again of [null, 30_000]) {
      let isShort = false
      const rows = fakeRows({
        total: 30_000,
        rows: (offset) => ({
          rows: isShort ? [] : Array.from({ length: 100 }, (_, i) => tree(offset + i)),
          hasMore: !isShort,
        }),
        count: () => (isShort ? again : 30_000),
      })
      const store = createRowStore(rows)
      store.look(look(0))
      await rows.answer()
      isShort = true
      store.look(look(25_000))
      await rows.answer()
      expect(store.seen().total, String(again)).toBe(25_000)
    }
  })
})

it('another list asks for nothing where the one before was left', async () => {
  const before = createRowStore(fakeRows({ total: 5_000 }))
  before.look(look(2_500))
  await (before.source as FakeRows).answer()
  const rows = fakeRows({ total: 5_000 })
  const store = createRowStore(rows, before.seen())
  store.look(look(2_500))
  await rows.answer()
  expect(rows.asked).toEqual([0, 100])
})
