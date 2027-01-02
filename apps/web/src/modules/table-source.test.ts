import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import { NO_QUERY } from '../grid/filters/query.ts'
import { createLeftKeeper } from '../texts/left-keeper.ts'
import { tableReader, type LeftTurn, type TableReader } from './table-source.ts'

// Which questions of a table wait for which (decision 0021, section 3): the server takes three of one person at a time.

const NOTE = { path: 'note', write: { field: 'note', required: false } }
const VIEW = {
  ...{ id: 'lifts', recordType: 'lift', stamp: 'now', columns: [NOTE], filters: [], sort: [] },
  ...{ person: 'me', texts: true, doubts: { late: {} } },
} as unknown as TableView
/** Also what is asked a moment later. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
}

interface World {
  readonly reader: TableReader
  /** The same table, opened again. */
  readonly again: () => TableReader
  /** Every question, in the order it was asked. */
  readonly asked: string[]
  /** What is on its way now. */
  readonly running: string[]
  readonly signals: (AbortSignal | undefined)[]
  /** What was asked of the values that wait for a yes. */
  readonly listed: object[]
  readonly answer: (name: string, data?: object) => Promise<void>
  readonly refuse: (name: string) => Promise<void>
  readonly write: () => void
}
function world(view: object = {}): World {
  const [asked, running]: string[][] = [[], []]
  const signals: (AbortSignal | undefined)[] = []
  const listed: object[] = []
  const ends = new Map<string, (result: object) => void>()
  let writes = 0
  const ask = (name: string) => () =>
    new Promise((resolve) => {
      asked?.push(name)
      running?.push(name)
      ends.set(name, (result) => {
        running?.splice(running.indexOf(name), 1)
        resolve(result)
      })
    })
  const records = {
    ...{ records: ask('list'), options: ask('options'), writes: () => writes },
    proposals: {
      count: ask('proposals'),
      list: (_project: string, _type: string, sent: object) => {
        listed.push(sent)
        return ask('waiting')()
      },
    },
    texts: (_project: string, _type: string, signal?: AbortSignal) => {
      signals.push(signal)
      return ask('texts')()
    },
    recordCount: (_project: string, _type: string, { filter }: { readonly filter?: unknown }) =>
      ask(filter === undefined ? 'count' : 'doubtful')(),
  } as unknown as RecordsClient
  const left = createLeftKeeper()
  const again = (): TableReader =>
    tableReader({
      ...{ records, projectId: 'p', view: { ...VIEW, ...view }, isOpen: () => true, left },
      ...{ onRows: () => undefined, onOutdated: () => undefined },
    })
  const end = async (name: string, result: object): Promise<void> => {
    ends.get(name)?.(result)
    await settle()
  }
  return {
    ...{ reader: again(), again, asked: asked ?? [], running: running ?? [], signals, listed },
    answer: (name, data = {}) => end(name, { ok: true, data: { stamp: 'now', ...data } }),
    refuse: (name) =>
      end(name, { ok: false, error: { code: 'service_busy', fields: [], retryAfterSeconds: 0 } }),
    write: () => {
      writes += 1
    },
  }
}
const PAGE = { offset: 0, limit: 50 }
const ROWS = { rows: [], hasMore: false }
const TEXTS = { groups: [], more: false }
const turn = (isAnew = false): LeftTurn => ({ signal: new AbortController().signal, isAnew })
/** The table has read what it shows. */
async function opened({ answer }: World, reader: TableReader): Promise<void> {
  void reader.source(NO_QUERY).rows(PAGE)
  await settle()
  await answer('list', ROWS)
}
afterEach(() => {
  vi.restoreAllMocks()
})

describe('how much waits for a yes', () => {
  it('is asked after the table itself, and takes turns with what an upload has left', async () => {
    const here = world()
    const { reader, running, answer } = here
    const counts = { toDecide: { values: 2, records: 1 } }
    const found = reader.proposals(new AbortController().signal)
    void reader.leftovers(turn())
    await settle()
    expect(running).toEqual([])
    await opened(here, reader)
    expect(running).toEqual(['proposals'])
    // A place is left for the rows of another filter.
    void reader.source(NO_QUERY).rows(PAGE)
    await settle()
    expect(running).toEqual(['proposals', 'list'])
    await answer('proposals', counts)
    expect(await found).toMatchObject(counts)
    await answer('list', ROWS)
    expect(running).toEqual(['texts'])
  })

  it('is not asked for who changes nothing here, nor once nobody waits for it', async () => {
    const here = world({ columns: [{ path: 'note' }] })
    await opened(here, here.reader)
    expect(await here.reader.proposals(new AbortController().signal)).toBeNull()
    const gone = world()
    const end = new AbortController()
    const found = gone.reader.proposals(end.signal)
    end.abort()
    await opened(gone, gone.reader)
    expect(await found).toBeNull()
    expect([here.asked, gone.asked]).toEqual([['list'], ['list']])
  })
})

describe('which values of some records wait', () => {
  const ids = ['a', 'b']
  const isHere = (): boolean => true

  it('is asked after the rows, for all of them at once, and on to the last one', async () => {
    const here = world()
    const { reader, running, listed, answer } = here
    const found = reader.waiting(ids, isHere)
    await settle()
    expect(running).toEqual([])
    await opened(here, reader)
    expect(listed).toEqual([{ recordIds: ids, status: 'open' }])
    await answer('waiting', { proposals: [{ id: 'one' }, { id: 'two' }], hasMore: true })
    expect(listed[1]).toEqual({ recordIds: ids, status: 'open', after: 'two' })
    await answer('waiting', { proposals: [{ id: 'three' }], hasMore: false })
    expect((await found)?.map(({ id }) => id)).toEqual(['one', 'two', 'three'])
  })

  it('is not known when the rights are others by now', async () => {
    const here = world()
    const found = here.reader.waiting(ids, isHere)
    await opened(here, here.reader)
    await here.answer('waiting', { stamp: 'later', proposals: [], hasMore: false })
    expect(await found).toBeNull()
  })
})

describe('what an upload has left', () => {
  it('is asked after the rows and their number, one question after the other', async () => {
    const { reader, running, answer } = world()
    const found = reader.leftovers(turn())
    await settle()
    expect(running).toEqual([])
    const source = reader.source(NO_QUERY)
    void source.rows(PAGE)
    void source.count()
    await settle()
    expect(running).toEqual(['list', 'count'])
    await answer('list', ROWS)
    expect(running).toEqual(['count'])
    await answer('count', { count: 1 })
    expect(running).toEqual(['texts'])
    await answer('texts', TEXTS)
    expect(running).toEqual(['doubtful'])
    await answer('doubtful', { count: 4 })
    expect(await found).toEqual({ ...TEXTS, doubtful: 4 })
  })

  it('keeps nobody waiting: a cell that is opened and a filter go beside it and before it', async () => {
    const here = world()
    const { reader, running, answer } = here
    await opened(here, reader)
    void reader.leftovers(turn())
    await settle()
    void reader.cellOptions({ field: 'note', for: 'write', search: '' } as never)
    void reader.source(NO_QUERY).rows(PAGE)
    await settle()
    // No more than the server takes.
    expect(running).toEqual(['texts', 'options', 'list'])
    await answer('texts', TEXTS)
    expect(running).toEqual(['options', 'list'])
    await answer('options', { options: [], hasMore: false })
    expect(running).toEqual(['list'])
    await answer('list', ROWS)
    expect(running).toEqual(['doubtful'])
  })

  it.each<[string, object, boolean]>([
    ['only reads', { columns: [{ path: 'note' }] }, false],
    ['only writes into new records', { columns: [{ write: { only: 'create' } }] }, false],
    ['fills a column by a file alone', { columns: [{ load: { field: 'note' } }] }, true],
    [
      'fills one the table does not show',
      { columns: [], imports: { others: [{ write: { only: 'update' } }] } },
      true,
    ],
  ])('is asked for who can correct it: who %s', async (_, view, isAsked) => {
    const here = world(view)
    await opened(here, here.reader)
    void here.reader.leftovers(turn())
    await settle()
    expect(here.asked).toEqual(isAsked ? ['list', 'texts'] : ['list'])
  })

  it('asks nothing of a table that has neither, and only what it may have', async () => {
    const none = world({ texts: undefined, doubts: undefined })
    expect(await none.reader.leftovers(turn())).toEqual({ ...TEXTS, doubtful: 0 })
    expect(none.asked).toEqual([])
    for (const [view, name] of [
      [{ doubts: undefined }, 'texts'],
      [{ texts: undefined }, 'doubtful'],
    ] as const) {
      const here = world(view)
      await opened(here, here.reader)
      const found = here.reader.leftovers(turn())
      await settle()
      await here.answer(name, { ...TEXTS, count: 0 })
      expect(await found).toEqual({ ...TEXTS, doubtful: 0 })
      expect(here.asked).toEqual(['list', name])
    }
  })

  it('tries again by itself when the server is busy', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const here = world()
    const { reader, asked, answer, refuse } = here
    await opened(here, reader)
    const found = reader.leftovers(turn())
    await settle()
    await refuse('texts')
    expect(asked).toEqual(['list', 'texts', 'texts'])
    await answer('texts', TEXTS)
    await refuse('doubtful')
    await answer('doubtful', { count: 2 })
    expect(await found).toEqual({ ...TEXTS, doubtful: 2 })
  })

  it('ends with the table it is of', async () => {
    const here = world()
    const { reader, asked, signals, refuse } = here
    await opened(here, reader)
    const wanted = new AbortController()
    const found = reader.leftovers({ signal: wanted.signal, isAnew: false })
    await settle()
    expect(signals).toEqual([wanted.signal])
    wanted.abort()
    await refuse('texts')
    expect(await found).toBeNull()
    expect(asked).toEqual(['list', 'texts'])
  })

  it('is not asked again of a table they come back to, unless something was written', async () => {
    const here = world()
    const { again, asked, answer, write } = here
    const read = async (reader: TableReader, isAnew = false): Promise<readonly string[]> => {
      const before = asked.length
      await opened(here, reader)
      const found = reader.leftovers(turn(isAnew))
      await settle()
      await answer('texts', TEXTS)
      await answer('doubtful', { count: 3 })
      expect(await found).toEqual({ ...TEXTS, doubtful: 3 })
      return asked.slice(before + 1)
    }
    const BOTH = ['texts', 'doubtful']
    expect(await read(again())).toEqual(BOTH)
    expect(await read(again())).toEqual([])
    expect(await read(again(), true)).toEqual(BOTH)
    write()
    expect(await read(again())).toEqual(BOTH)
    const later = Date.now() + 61_000
    vi.spyOn(Date, 'now').mockReturnValue(later)
    expect(await read(again())).toEqual(BOTH)
  })

  it('is not told where it was read with other rights than the table', async () => {
    const here = world()
    await opened(here, here.reader)
    const found = here.reader.leftovers(turn())
    await settle()
    await here.answer('texts', { ...TEXTS, stamp: 'other' })
    expect(await found).toBeNull()
  })
})
