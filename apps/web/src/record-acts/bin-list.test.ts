import { describe, expect, it } from 'vitest'
import type { GridRow } from '../grid/types.ts'
import { createBinList, type AskDeleted, type DeletedAsked, type DeletedPage } from './bin-list.ts'

// The records in the bin, page by page (decision 0023, NK-3 §3), beside a server where others delete and bring back
// meanwhile: what is read stays where it is, none is there twice, and none is left out.

const START = Date.parse('2026-12-26T09:00:00.000Z')
interface Bin {
  /** The one that was deleted last is the first. */
  rows: { readonly id: string; readonly at: number }[]
  readonly asked: DeletedAsked[]
  readonly ask: AskDeleted
}
/** So many were deleted, the last one last; `everyMs` 0: all at once. */
function binOf(count: number, everyMs = 1000): Bin {
  const asked: DeletedAsked[] = []
  const bin: Bin = {
    rows: Array.from({ length: count }, (_, n) => ({
      id: `r${String(n).padStart(4, '0')}`,
      at: START + (count - n) * everyMs,
    })),
    asked,
    ask: (what) => {
      asked.push(what)
      const { until, offset, limit } = what
      // as the server: the last first, and those of one moment by their ids
      const rows = bin.rows
        .filter(({ at }) => until === undefined || at <= Date.parse(until))
        .sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))
      const page: DeletedPage = {
        rows: rows.slice(offset, offset + limit).map(({ id, at }): GridRow => {
          const values = {
            updated_at: new Date(at).toISOString(),
            updated_by: { id: 'u', name: 'Ece Örnek' },
          }
          return { id, version: 2, key: id.toUpperCase(), values, closed: [] }
        }),
        hasMore: rows.length > offset + limit,
      }
      return Promise.resolve(page)
    },
  }
  return bin
}
const settled = async (): Promise<void> => {
  for (let i = 0; i < 100; i += 1) await Promise.resolve()
}
const idsOf = (list: ReturnType<typeof createBinList>): readonly string[] =>
  list.seen().rows.map(({ row }) => row.id)

describe('the list', () => {
  it('says who and when, asks for what the sentence takes, and that there is no more', async () => {
    const bin = binOf(1)
    const list = createBinList({ ask: bin.ask, columns: ['rate'] })
    list.more()
    expect(list.seen().isReading).toBe(true)
    await settled()
    expect(bin.asked).toEqual([
      { columns: ['rate', 'updated_by', 'updated_at'], offset: 0, limit: 50 },
    ])
    expect(list.seen()).toMatchObject({
      ...{ hasMore: false, isReading: false, failed: null },
      rows: [{ by: { name: 'Ece Örnek' }, at: '2026-12-26T09:00:01.000Z', row: { key: 'R0000' } }],
    })
    list.more()
    expect(bin.asked).toHaveLength(1)
  })

  it('goes on where it was, though others were deleted and came back meanwhile', async () => {
    const bin = binOf(120)
    const all = bin.rows.map(({ id }) => id)
    const list = createBinList({ ask: bin.ask, columns: [] })
    list.more()
    await settled()
    const newer = Array.from({ length: 60 }, (_, n) => ({
      ...{ id: `new-${String(n)}`, at: START + 999_000 + n },
    }))
    // Of those that are on screen ten have come back, and as many of those that are not.
    const gone = new Set([...all.slice(5, 15), ...all.slice(60, 70)])
    bin.rows = [...newer, ...bin.rows.filter(({ id }) => !gone.has(id))]
    list.more()
    await settled()
    list.more()
    await settled()
    const expected = [...all.slice(0, 50), ...all.slice(50).filter((id) => !gone.has(id))]
    expect(idsOf(list)).toEqual(expected)
    expect(list.seen().hasMore).toBe(false)
  })

  it('of many that were deleted at the same moment none is left out', async () => {
    const bin = binOf(170, 0)
    const list = createBinList({ ask: bin.ask, columns: [] })
    for (let i = 0; i < 6; i += 1) {
      list.more()
      await settled()
    }
    expect(idsOf(list)).toEqual(bin.rows.map(({ id }) => id))
  })

  it('and none when some of them come back while the next page is looked for', async () => {
    const bin = binOf(170, 0)
    const all = bin.rows.map(({ id }) => id)
    let asked = 0
    const list = createBinList({
      ask: (what) => {
        asked += 1
        // between the two questions for the second page
        if (asked === 3) bin.rows = bin.rows.filter(({ id }) => !all.slice(3, 6).includes(id))
        return bin.ask(what)
      },
      columns: [],
    })
    for (let i = 0; i < 6; i += 1) {
      list.more()
      await settled()
    }
    expect(idsOf(list)).toEqual(all)
    expect(list.seen()).toMatchObject({ hasMore: false, failed: null })
  })

  it('that could not be read keeps what is there, and is asked for once more', async () => {
    const bin = binOf(60)
    const answers: (null | 'busy')[] = [null, 'busy']
    const list = createBinList({
      ask: (what) =>
        answers.length > 0 ? Promise.resolve(answers.shift() ?? null) : bin.ask(what),
      columns: [],
    })
    list.more()
    await settled()
    expect(list.seen()).toMatchObject({ rows: [], failed: 'unread', isReading: false })
    list.more()
    await settled()
    expect(list.seen().failed).toBe('busy')
    list.more()
    await settled()
    expect([list.seen().rows.length, list.seen().failed]).toEqual([50, null])
  })

  it('that goes round for ever is given up, and closed it asks no more', async () => {
    const bin = binOf(60, 0)
    let isRound = false
    const asks: DeletedAsked[] = []
    const list = createBinList({
      ask: async (what) => {
        asks.push(what)
        const page = await bin.ask({ ...what, offset: isRound ? 0 : what.offset })
        return page === null || page === 'busy' ? page : { ...page, hasMore: true }
      },
      columns: [],
    })
    list.more()
    await settled()
    isRound = true
    list.more()
    for (let i = 0; i < 20; i += 1) await settled()
    expect(list.seen()).toMatchObject({ isReading: false, failed: 'unread' })
    expect(list.seen().rows).toHaveLength(50)
    expect(asks.length).toBeLessThan(20)
    const before = asks.length
    list.more()
    list.stop()
    for (let i = 0; i < 20; i += 1) await settled()
    expect(asks).toHaveLength(before + 1)
  })

  it('asks for no more columns than the server takes, and always for who and when', async () => {
    const bin = binOf(1)
    const columns = Array.from({ length: 199 }, (_, n) => `c${String(n)}`)
    createBinList({ ask: bin.ask, columns: ['updated_by', ...columns] }).more()
    await settled()
    const asked = bin.asked[0]?.columns ?? []
    expect([asked.length, new Set(asked).size]).toEqual([200, 200])
    expect(asked.slice(-2)).toEqual(['updated_by', 'updated_at'])
  })

  it('is asked for once at a time, and what comes after it was closed is not shown', async () => {
    const bin = binOf(60)
    const list = createBinList({ ask: bin.ask, columns: [] })
    list.more()
    list.more()
    expect(bin.asked).toHaveLength(1)
    list.stop()
    await settled()
    expect(list.seen().rows).toEqual([])
    list.more()
    expect(bin.asked).toHaveLength(1)
  })
})
