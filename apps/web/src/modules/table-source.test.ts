import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import { NO_QUERY } from '../grid/filters/query.ts'
import { tableReader, type TableReader } from './table-source.ts'

// Which questions of a table wait for which (decision 0021, section 3): the server takes three of one person at a time.

const VIEW = {
  ...{ id: 'lifts', recordType: 'lift', stamp: 'now', columns: [], filters: [], sort: [] },
} as unknown as TableView
const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve()
}

interface World {
  readonly reader: TableReader
  /** What is on its way now, in the order it was asked. */
  readonly running: string[]
  readonly answer: (name: string, data?: object) => Promise<void>
}
function world(): World {
  const running: string[] = []
  const ends = new Map<string, (data: object) => void>()
  const ask = (name: string) => () =>
    new Promise((resolve) => {
      running.push(name)
      ends.set(name, (data) => {
        running.splice(running.indexOf(name), 1)
        resolve({ ok: true, data: { stamp: 'now', ...data } })
      })
    })
  const records = {
    ...{ records: ask('list'), texts: ask('texts'), options: ask('options') },
    recordCount: (_project: string, _type: string, { filter }: { readonly filter?: unknown }) =>
      ask(filter === undefined ? 'count' : 'doubtful')(),
  } as unknown as RecordsClient
  const reader = tableReader({
    ...{ records, projectId: 'p', view: VIEW, isOpen: () => true },
    ...{ onRows: () => undefined, onOutdated: () => undefined },
  })
  return {
    reader,
    running,
    answer: async (name, data = {}) => {
      ends.get(name)?.(data)
      await settle()
    },
  }
}
const PAGE = { offset: 0, limit: 50 }
afterEach(() => {
  vi.restoreAllMocks()
})

describe('what an upload has left', () => {
  it('does not keep a cell that is opened waiting for what it can be set to', async () => {
    const { reader, running, answer } = world()
    const source = reader.source(NO_QUERY)
    void source.rows(PAGE)
    void reader.leftovers()
    void source.count()
    await settle()
    // No more than the server takes.
    expect(running).toEqual(['list', 'texts', 'count'])
    await answer('count', { count: 1 })
    void reader.cellOptions({ field: 'note', for: 'write', search: '' } as never)
    await settle()
    expect(running).toEqual(['list', 'texts', 'options'])
    await answer('texts', { groups: [], more: false })
    expect(running).toEqual(['list', 'options', 'doubtful'])
  })

  it('comes after the rows of the table, also those that are asked for later', async () => {
    const { reader, running, answer } = world()
    void reader.source(NO_QUERY).rows(PAGE)
    await settle()
    void reader.source(NO_QUERY).rows(PAGE)
    await settle()
    void reader.leftovers()
    await settle()
    void reader.source(NO_QUERY).rows(PAGE)
    await settle()
    expect(running).toEqual(['list', 'list'])
    await answer('list', { rows: [], hasMore: false })
    expect(running).toEqual(['list', 'list'])
  })

  it('is not told where it was read with other rights than the table', async () => {
    const { reader, answer } = world()
    const found = reader.leftovers()
    await settle()
    await answer('texts', { groups: [], more: false, stamp: 'other' })
    expect(await found).toBeNull()
  })
})
