import { act, StrictMode, useState, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardRecord, LinkedRecords } from '../api/card-schemas.ts'
import type { ApiResult } from '../api/contract.ts'
import type { CardAt, CardReader } from './card-reader.ts'
import {
  cardServer,
  GROVE_CARD,
  given,
  held,
  linkedGroup,
  linkedOf,
  refused,
  TREE_CARD,
  treeRecord,
  type CardServer,
} from './test-card.ts'
import { NEXT_WAIT_MS, useCard, type CardNow } from './use-card.ts'

// How a card is read beside the table (decision 0032, part B): in which order, how often, and that nothing of another
// record, of other rights or of another person is ever on it.

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let now: CardNow
let server: CardServer
interface Shown {
  readonly reader: CardReader | null
  readonly at: CardAt
  readonly version: number | null
  readonly acted?: number
}
let shown: Shown
/** Every record that was ever on the card, beside the one it was the card of. */
let seen: { readonly at: string; readonly record: string }[]

const tree = (id: string): CardAt => ({ type: 'tree', id })

function Card({ reader, at, version, acted }: Shown): ReactElement | null {
  const card = useCard(reader, at, version, acted)
  // eslint-disable-next-line react-hooks/globals -- what is drawn is what the tests look at
  now = card
  if (card.record !== null) seen.push({ at: at.id, record: card.record.id })
  return null
}
/** The table has another reader by itself, until the test gives it one. */
let renew: (reader: CardReader | null) => void
function Page({ reader, ...more }: Shown): ReactElement {
  const [own, setOwn] = useState({ given: reader, reader })
  if (own.given !== reader) setOwn({ given: reader, reader })
  // eslint-disable-next-line react-hooks/globals -- the server of the test tells of it
  renew = (next) => {
    setOwn({ given: reader, reader: next })
  }
  return <Card {...more} reader={own.reader} />
}
/** Long enough for what is said at once to arrive. */
const settle = (ms = 0): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
    for (let i = 0; i < 40; i += 1) await Promise.resolve()
  })
const draw = async (more: Partial<Shown>): Promise<void> => {
  shown = { ...shown, ...more }
  act(() => {
    root.render(
      <StrictMode>
        <Page {...shown} />
      </StrictMode>,
    )
  })
  await settle()
}
/** What the card was told since. */
const newlyAsked = (): readonly string[] => server.asked.splice(0)

beforeEach(async () => {
  vi.useFakeTimers()
  root = createRoot(document.createElement('div'))
  seen = []
  server = cardServer()
  shown = { reader: null, at: tree('1'), version: null }
  await draw({})
})
afterEach(() => {
  act(() => {
    root.unmount()
  })
  vi.useRealTimers()
})

describe('what is asked', () => {
  it('is nothing without a table; then the layout, the record, and what points to it', async () => {
    expect(newlyAsked()).toEqual([])
    await draw({ reader: server.reader() })
    expect(new Set(newlyAsked())).toEqual(new Set(['card tree', 'record 1', 'linked 1']))
    expect(now).toMatchObject({ layout: TREE_CARD, record: { id: '1' }, linked: [], problem: null })
  })

  it('is the layout once for a type, and no linked ones where the card has no place for them', async () => {
    await draw({ reader: server.reader() })
    newlyAsked()
    await draw({ at: tree('2') })
    await settle(NEXT_WAIT_MS)
    expect(newlyAsked()).toEqual(['record 2', 'linked 2'])
    await draw({ at: { type: 'grove', id: 'g' } })
    await settle(NEXT_WAIT_MS)
    expect(newlyAsked()).toEqual(['card grove', 'record g'])
  })

  it('is only the record they stay on, of those they go past', async () => {
    await draw({ reader: server.reader() })
    newlyAsked()
    for (const id of ['2', '3', '4']) {
      await draw({ at: tree(id) })
      await settle(NEXT_WAIT_MS - 1)
    }
    expect(newlyAsked()).toEqual([])
    await settle(1)
    expect(newlyAsked()).toEqual(['record 4', 'linked 4'])
  })

  it('is that alone also where the table tells of each row a moment after they are in it', async () => {
    await draw({ reader: server.reader() })
    newlyAsked()
    for (const id of ['2', '3']) {
      await draw({ at: tree(id), version: null })
      await draw({ version: 1 })
    }
    expect(newlyAsked()).toEqual([])
    await settle(NEXT_WAIT_MS)
    expect(newlyAsked()).toEqual(['record 3', 'linked 3'])
  })

  it('is one that is gone no more, whatever the table knows of it, until the person does something', async () => {
    let isThere = false
    server.record = (_type, id) => (isThere ? given(treeRecord(id)) : refused('not_found'))
    await draw({ reader: server.reader(), version: 1, acted: 0 })
    expect(now.problem).toBe('gone')
    newlyAsked()
    await draw({ version: null })
    expect([newlyAsked(), now.problem]).toEqual([[], 'gone'])
    isThere = true
    await draw({ acted: 1 })
    expect(newlyAsked()).toEqual(['record 1', 'linked 1'])
    expect(now).toMatchObject({ record: { id: '1' }, problem: null })
    isThere = false
    await draw({ acted: 2 })
    expect(now).toMatchObject({ record: null, problem: 'gone' })
  })

  it('is nothing for an address in which no record can be called so', async () => {
    await draw({ reader: server.reader(), at: { type: 'tree', id: '../x', isBad: true } })
    expect([newlyAsked(), now.problem]).toEqual([[], 'gone'])
  })

  it('is asked again a little later of a server that is busy', async () => {
    let times = 0
    server.record = (_type, id) => {
      times += 1
      const busy = refused('service_busy', { retryAfterSeconds: 1 })
      return times === 1 ? busy : given(treeRecord(id))
    }
    vi.spyOn(Math, 'random').mockReturnValue(0)
    shown = { ...shown, reader: server.reader() }
    await draw({})
    await settle(500)
    expect(now.record).toBeNull()
    expect(now.problem).toBeNull()
    await settle(600)
    expect(now.record?.id).toBe('1')
  })
})

describe('another record', () => {
  it.each([
    ['what points to it is still on its way', 'linked'],
    ['it could not be read', 'record'],
  ] as const)('leads back to the one before, also while %s', async (_name, what) => {
    await draw({ reader: server.reader() })
    const { record, linked } = server
    const late = held<ApiResult<LinkedRecords>>()
    if (what === 'linked')
      server.linked = (type, id, ...more) => (id === '2' ? late.answer : linked(type, id, ...more))
    else server.record = (type, id) => (id === '2' ? refused('unknown_error') : record(type, id))
    await draw({ at: tree('2') })
    await settle(NEXT_WAIT_MS)
    expect(now).toMatchObject(what === 'linked' ? { record: { id: '2' } } : { problem: 'failed' })
    await draw({ at: tree('1') })
    late.give(refused('unknown_error'))
    await settle(NEXT_WAIT_MS)
    expect(now).toMatchObject({ record: { id: '1' }, linked: [], problem: null })
  })

  it('never has a value of the one before, also when that comes late', async () => {
    const late = held<ApiResult<CardRecord>>()
    await draw({ reader: server.reader() })
    server.record = (_type, id) => (id === '2' ? late.answer : given(treeRecord(id)))
    await draw({ at: tree('2') })
    expect(now.record).toBeNull()
    // the card itself stays where it is
    expect(now.layout).toBe(TREE_CARD)
    await settle(NEXT_WAIT_MS)
    await draw({ at: tree('3') })
    await settle(NEXT_WAIT_MS)
    late.give(given(treeRecord('2')))
    await settle()
    expect(now.record?.id).toBe('3')
    expect(seen.filter(({ at, record }) => at !== record)).toEqual([])
    expect(seen.some(({ record }) => record === '2')).toBe(false)
  })

  it('stays when the answer for the one before comes after its own', async () => {
    server = cardServer(undefined, 3)
    const late = held<ApiResult<CardRecord>>()
    await draw({ reader: server.reader() })
    server.record = (_type, id) => (id === '2' ? late.answer : given(treeRecord(id)))
    for (const id of ['2', '3']) {
      await draw({ at: tree(id) })
      await settle(NEXT_WAIT_MS)
    }
    expect(now.record?.id).toBe('3')
    late.give(given(treeRecord('2')))
    await settle()
    expect(now.record?.id).toBe('3')
  })

  it('is not lost by a layout that comes after they have gone on', async () => {
    const late = held<ApiResult<typeof TREE_CARD>>()
    server.card = () => late.answer
    await draw({ reader: server.reader() })
    await draw({ at: tree('2') })
    await settle(NEXT_WAIT_MS)
    late.give(given(TREE_CARD))
    await settle()
    expect(now.record?.id).toBe('2')
    expect(newlyAsked().filter((one) => one === 'card tree')).toHaveLength(1)
  })

  it('has meanwhile the fields of the one before left out: most of the card stays where it is', async () => {
    server.record = (_type, id) => given(treeRecord(id, {}, { unmet: ['felled_why'] }))
    await draw({ reader: server.reader() })
    await draw({ at: tree('2') })
    expect(now).toMatchObject({ record: null, unmet: ['felled_why'] })
  })
})

describe('the record as the table knows it', () => {
  it('is read again when it is a later one; what is there stays until the answer', async () => {
    await draw({ reader: server.reader(), version: 1 })
    newlyAsked()
    const later = held<ApiResult<CardRecord>>()
    server.record = () => later.answer
    await draw({ version: 2 })
    expect(newlyAsked()).toEqual(['record 1'])
    expect(now.record?.version).toBe(1)
    later.give(given(treeRecord('1', { note: 'yeni' }, { version: 2 })))
    await settle()
    expect(now.record).toMatchObject({ version: 2, values: { note: 'yeni' } })
    expect(newlyAsked()).toEqual(['linked 1'])
  })

  it('is not read again for what the card has already, nor when the table has the row no more', async () => {
    server.record = (_type, id) => given(treeRecord(id, {}, { version: 5 }))
    await draw({ reader: server.reader(), version: null })
    newlyAsked()
    for (const version of [4, 5, null]) await draw({ version })
    expect(newlyAsked()).toEqual([])
  })
})

describe('other rights', () => {
  /** As the page does it: the table is taken away, and there is another reader for the one that is read then. */
  const withTable = (stampOfNow = 'stamp-1'): void => {
    server = cardServer(() => {
      renew(null)
      setTimeout(() => {
        renew(server.reader(stampOfNow))
      }, 10)
    })
  }

  it('are never shown: the table is read again, and with it the card', async () => {
    withTable('stamp-2')
    server.record = (_type, id) => given(treeRecord(id, {}, { stamp: 'stamp-2' }))
    server.linked = () => given({ ...linkedOf(), stamp: 'stamp-2' })
    await draw({ reader: server.reader('stamp-1') })
    expect(server.outdated).toBe(1)
    expect(now).toMatchObject({ layout: null, record: null })
    server.card = () => given({ ...TREE_CARD, stamp: 'stamp-2' })
    await settle(10)
    expect(server.outdated).toBe(1)
    expect(now).toMatchObject({ record: { stamp: 'stamp-2' }, linked: [], problem: null })
  })

  it('take the values away at once, when the table is read again', async () => {
    await draw({ reader: server.reader() })
    expect(now.record).not.toBeNull()
    await draw({ reader: null })
    expect(now).toMatchObject({ record: null, linked: null, layout: null })
    // nor are they there under the reader of now, before it has read them itself
    const late = held<ApiResult<CardRecord>>()
    server.record = () => late.answer
    await draw({ reader: server.reader() })
    expect(now.record).toBeNull()
  })

  it('that never agree have the table read three times and no more; then it can be tried again', async () => {
    withTable()
    server.record = (_type, id) => given(treeRecord(id, {}, { stamp: 'never' }))
    await draw({ reader: server.reader(), version: 1 })
    for (let i = 0; i < 6; i += 1) await settle(100)
    expect(server.outdated).toBe(3)
    expect(now).toMatchObject({ problem: 'failed', record: null })
    server.record = (_type, id) => given(treeRecord(id))
    act(() => {
      now.onRetry()
    })
    expect(now.problem).toBeNull()
    await settle(1_000)
    expect(now).toMatchObject({ problem: null, record: { id: '1' } })
    expect(server.outdated).toBe(3)
  })

  it('are counted for the history as well, though all the rest agrees', async () => {
    withTable()
    server.history = () => given({ ...HISTORY, stamp: 'never' })
    await draw({ reader: server.reader() })
    for (let i = 0; i < 6; i += 1) {
      void now.ask('1')
      await settle(1_000)
    }
    expect(server.outdated).toBe(3)
    expect(now.problem).toBe('failed')
  })
})
const HISTORY = { operations: [], fields: [], lists: {}, next: null, stamp: '' }

describe('a record that is not there', () => {
  it.each([
    ['not_found', 'record'],
    ['forbidden', 'record'],
    ['validation_failed', 'record'],
    ['not_found', 'card'],
    ['forbidden', 'linked'],
  ] as const)('%s for the %s says so, and the table is left alone', async (code, what) => {
    server[what] = () => refused(code)
    await draw({ reader: server.reader() })
    expect(now).toMatchObject({ problem: 'gone', record: null, linked: null })
    expect(server.outdated).toBe(0)
  })

  it('goes from the card when it is read again', async () => {
    await draw({ reader: server.reader(), version: 1 })
    server.record = () => refused('not_found')
    await draw({ version: 2 })
    expect(now).toMatchObject({ problem: 'gone', record: null })
    expect(server.outdated).toBe(0)
  })

  it('is told by its history too, which leaves the table alone', async () => {
    server.history = () => refused('forbidden')
    await draw({ reader: server.reader() })
    await expect(now.ask('1')).resolves.toEqual({ kind: 'gone' })
    expect(server.outdated).toBe(0)
  })
})

it('shows nothing that was read for somebody else', async () => {
  server.card = () => given({ ...TREE_CARD, person: 'person-2' })
  await draw({ reader: server.reader() })
  expect(now).toMatchObject({ problem: 'other', record: null, layout: null })
  expect(server.others).toBeGreaterThan(0)
  expect(server.asked).not.toContain('record 1')
})

describe('what points to the record', () => {
  it('may fail alone, and be asked for again', async () => {
    server.linked = () => refused('network_error')
    await draw({ reader: server.reader() })
    expect(now).toMatchObject({ problem: null, record: { id: '1' }, linked: 'failed' })
    server.linked = () => given(linkedOf(linkedGroup('nest', 'tree', ['a'])))
    act(() => {
      now.onRetry()
    })
    // the record stays meanwhile
    expect(now).toMatchObject({ record: { id: '1' }, linked: null })
    await settle()
    expect(now.linked).toMatchObject([{ records: [{ id: 'a' }] }])
  })

  it('goes on after the last one that is there', async () => {
    const first = linkedGroup('nest', 'tree', ['a', 'b'], { count: 3, hasMore: true })
    server.linked = (_type, _id, after) =>
      given(linkedOf(after === undefined ? first : linkedGroup('nest', 'tree', ['c'])))
    await draw({ reader: server.reader() })
    newlyAsked()
    act(() => {
      now.more.onMore(first)
    })
    expect(now.more.reading).toBe('nest.tree')
    await settle()
    expect(newlyAsked()).toEqual(['linked 1 nest.tree after b'])
    expect(now.linked).toMatchObject([{ count: 3, hasMore: false, records: [{}, {}, { id: 'c' }] }])
    expect(now.more).toMatchObject({ reading: null, failed: null })
  })

  it('says of the rest alone that it could not be read; is read anew where its place is gone', async () => {
    const first = linkedGroup('nest', 'tree', ['a'], { hasMore: true })
    let further = refused('network_error')
    server.linked = (_type, _id, after) => (after === undefined ? given(linkedOf(first)) : further)
    await draw({ reader: server.reader() })
    const go = async (): Promise<void> => {
      act(() => {
        now.more.onMore(first)
      })
      await settle()
    }
    await go()
    expect(now.more.failed).toBe('nest.tree')
    expect(now.linked).toHaveLength(1)
    further = refused('validation_failed')
    newlyAsked()
    await go()
    expect(newlyAsked()).toEqual(['linked 1 nest.tree after a', 'record 1', 'linked 1'])
    expect(now).toMatchObject({ problem: null, more: { reading: null, failed: null } })
  })

  it('is not put under another record', async () => {
    const first = linkedGroup('nest', 'tree', ['a'], { hasMore: true })
    const late = held<ReturnType<CardServer['linked']>>()
    server.linked = async (_type, id, after) =>
      after === undefined
        ? given(linkedOf(id === '1' ? first : linkedGroup('nest', 'tree', ['z'])))
        : late.answer
    await draw({ reader: server.reader() })
    act(() => {
      now.more.onMore(first)
    })
    await settle()
    await draw({ at: tree('2') })
    late.give(given(linkedOf(linkedGroup('nest', 'tree', ['b']))))
    await settle(NEXT_WAIT_MS)
    expect(now.linked).toMatchObject([{ records: [{ id: 'z' }] }])
    expect(now.more.reading).toBeNull()
  })
})

it('reads a type of its own layout', async () => {
  await draw({ reader: server.reader(), at: { type: 'grove', id: 'g' } })
  expect(now.layout).toBe(GROVE_CARD)
})
