import { describe, expect, it, vi } from 'vitest'
import type { RecordChange, RecordsClient } from '../../api/records-client.ts'
import { createKeeper } from './keeper.ts'
import {
  createStorage,
  failure,
  NAMELESS,
  newId,
  PERSON,
  PROJECT,
  rig,
  rowOfFields,
  settled,
  SPOTS,
  storeOn,
  VIEW,
  type Rig,
} from './test-writes.ts'
import type { WriteStore } from './write-store.ts'

// Decision 0024, section 4, "Yazılan nerede durur".

const HOUR = 3_600_000

/** A tab whose server does not answer until it is told to. */
function silentRig(parts: Partial<Rig> = {}): {
  readonly all: Rig
  readonly sent: RecordChange[]
  readonly speak: () => void
} {
  const sent: RecordChange[] = []
  let isSilent = true
  const base = rig(parts)
  base.server.records.set('r1', { version: 1, fields: { no: 'r1', day: 'D0' } })
  const updateRecord: RecordsClient['updateRecord'] = (...asked) => {
    sent.push(asked[3])
    return isSilent ? new Promise(() => undefined) : base.server.update(...asked)
  }
  return {
    all: { ...base, client: { ...base.client, updateRecord } },
    sent,
    speak: () => {
      isSilent = false
    },
  }
}
const row = rowOfFields('r1', 1, { no: 'r1', day: 'D0' })
const write = (store: WriteStore, spot: keyof typeof SPOTS, value: string): void => {
  store.write({ view: VIEW, record: 'r1', spot: SPOTS[spot], row }, { text: value, value })
}
const loadedAgain = async (all: Rig, person?: string): Promise<WriteStore> => {
  all.locks.releaseAll()
  const store = storeOn(all, person)
  await settled()
  return store
}

describe('a page that is loaded again', () => {
  it('sends the same request, then what waited, and has the text of the cell that was open', async () => {
    const { all, sent, speak } = silentRig()
    const store = storeOn(all)
    await settled()
    write(store, 'day', 'D1')
    write(store, 'size', 'S1')
    store.open({ view: VIEW, record: 'r1', spot: SPOTS.heat, row })
    store.type('H 1')
    store.flush()
    speak()
    const next = await loadedAgain(all)
    expect(sent.map(({ requestId }) => requestId)[1]).toBe(sent[0]?.requestId)
    expect(sent[1]).toEqual(sent[0])
    await settled()
    expect(all.server.records.get('r1')).toMatchObject({
      ...{ version: 3, fields: { day: 'D1', size: 'S1' } },
    })
    expect(next.seen()).toMatchObject({ waiting: 0, unsaved: 1 })
    expect(next.seen().problems).toMatchObject([
      { record: 'r1', trouble: { code: 'left_open' }, cells: [{ text: 'H 1' }] },
    ])
    next.retry(next.seen().problems[0]?.id ?? '')
    expect(sent).toHaveLength(3)
  })

  it('and is refused then does not know whether it was written before', async () => {
    const { all, sent, speak } = silentRig()
    const store = storeOn(all)
    await settled()
    write(store, 'day', 'D1')
    // it was written, and the page went before the answer
    const [asked] = sent
    if (asked !== undefined) await all.server.update(PROJECT, 'thing', 'r1', asked)
    speak()
    all.server.session.refusal = 'forbidden'
    const next = await loadedAgain(all)
    await settled()
    expect(next.seen().problems).toMatchObject([{ trouble: { code: 'forbidden' } }])
    all.server.session.refusal = null
    write(next, 'day', 'D0')
    await settled()
    expect(all.server.records.get('r1')?.fields.day).toBe('D0')
  })

  it('that was sent is known before the request is on its way', async () => {
    const { all } = silentRig()
    const kept: (string | null)[] = []
    const store = storeOn({
      ...all,
      client: {
        ...all.client,
        updateRecord: (...asked) => {
          kept.push(all.storage.getItem(all.storage.key(0) ?? ''))
          expect(kept[0]).toContain(asked[3].requestId)
          return new Promise(() => undefined)
        },
      },
    })
    await settled()
    write(store, 'day', 'D1')
    expect(kept).toHaveLength(1)
  })

  it('an open cell nobody typed into is nothing', async () => {
    const { all } = silentRig()
    const store = storeOn(all)
    await settled()
    store.open({ view: VIEW, record: 'r1', spot: SPOTS.heat, row })
    expect(store.seen().unsaved).toBe(0)
    store.flush()
    expect((await loadedAgain(all)).seen().unsaved).toBe(0)
  })

  it('says of which record it was, also in a table that does not know it', async () => {
    const { all } = silentRig()
    const store = storeOn(all)
    await settled()
    store.refuse(
      { view: VIEW, record: 'r1', spot: SPOTS.day, row: { ...row, key: 'N 7' } },
      ...(['x', { code: 'program_error' }] as const),
    )
    store.refuse(
      { view: VIEW, record: 'r2', spot: SPOTS.day },
      ...(['y', { code: 'program_error' }] as const),
    )
    store.flush()
    const next = await loadedAgain(all)
    expect(next.seen().problems.map(({ number }) => number)).toEqual(['N 7', undefined])
    expect(next.seen().unreadable).toBe(0)
  })

  it('has no names in what it keeps', async () => {
    const { all, sent } = silentRig()
    const store = storeOn({
      ...all,
      client: {
        ...all.client,
        updateRecord: () => {
          const recordRefusal = { holder: { id: 'r9', key: 'Name of a record' } }
          return Promise.resolve(failure('key_taken', { recordRefusal }))
        },
      },
    })
    await settled()
    store.write(
      { view: VIEW, record: 'r1', spot: SPOTS.no, row },
      { text: 'k', value: 'id-of-it', shown: 'Name of a person' },
    )
    await settled()
    expect(store.seen().problems[0]).toMatchObject({
      ...{ trouble: { holder: { key: 'Name of a record' } } },
      cells: [{ shown: 'Name of a person' }],
    })
    const text = all.storage.getItem(all.storage.key(0) ?? '')
    expect(text).toContain('id-of-it')
    expect(text).not.toContain('Name of')
    expect(sent).toEqual([])
  })

  it('after half a day asks before it sends', async () => {
    const { all, sent } = silentRig()
    const store = storeOn(all)
    await settled()
    write(store, 'day', 'D1')
    all.locks.releaseAll()
    await all.clock.pass(13 * HOUR)
    const before = sent.length
    const next = await loadedAgain({ ...all })
    expect(next.seen()).toMatchObject({ halted: 'left_over', waiting: 1 })
    expect(sent).toHaveLength(before)
    next.resume()
    expect(sent).toHaveLength(before + 1)
  })

  it('of another person or project reads nothing, and leaves it where it is', async () => {
    const { all, sent } = silentRig()
    const store = storeOn(all)
    await settled()
    write(store, 'day', 'D1')
    const other = await loadedAgain(all, 'person-2')
    expect(other.seen().unsaved).toBe(0)
    const elsewhere = createKeeper({ ...all, newId }, PERSON, 'project-2')
    expect((await elsewhere.open()).queue).toEqual([])
    expect(sent).toHaveLength(1)
    expect((await loadedAgain(all)).seen().unsaved).toBe(1)
  })
})

describe('the owner', () => {
  it('a tab that was duplicated lets go of its copy; the first one goes on', async () => {
    const { all, sent } = silentRig()
    const store = storeOn(all)
    await settled()
    write(store, 'day', 'D1')
    const name = all.storage.key(0) ?? ''
    const copy = createStorage()
    copy.setItem(name, all.storage.getItem(name) ?? '')
    const second = storeOn({ ...all, storage: copy })
    await vi.waitFor(
      () => {
        expect(copy.getItem(name)).toBeNull()
      },
      { timeout: 4000 },
    )
    await settled()
    expect(second.seen().unsaved).toBe(0)
    expect(sent).toHaveLength(1)
    expect(all.storage.getItem(name)).not.toBeNull()
    // and keeps what is typed into it, as its own
    write(second, 'size', 'S2')
    expect(copy.getItem(name)).toContain('S2')
    expect(copy.getItem(name)).not.toContain('D1')
  })

  it('a page that gives its lock back a moment late has lost nothing', async () => {
    const { all } = silentRig()
    const first = storeOn(all)
    await settled()
    write(first, 'day', 'D1')
    const next = storeOn(all)
    write(next, 'size', 'S1')
    await new Promise((done) => setTimeout(done, 200))
    expect(next.seen().waiting).toBe(1)
    first.stop()
    await vi.waitFor(() => {
      expect(next.seen().waiting).toBe(2)
    })
  })
})

describe('before it is known what was kept', () => {
  /** What the page before has left: its lock is given back only when it is stopped. */
  const left = async (): Promise<ReturnType<typeof silentRig> & { readonly first: WriteStore }> => {
    const tab = silentRig()
    const first = storeOn(tab.all)
    await settled()
    write(first, 'day', 'D1')
    return { ...tab, first }
  }

  it('what is typed comes after that, also into the same cell', async () => {
    const { all, speak, first } = await left()
    const next = storeOn(all)
    write(next, 'day', 'D2')
    speak()
    first.stop()
    await vi.waitFor(() => {
      expect(all.server.records.get('r1')?.fields.day).toBe('D2')
    })
    await settled()
    expect(all.server.commits.map(({ value }) => value)).toEqual(['D1', 'D2'])
    expect(next.seen().unsaved).toBe(0)
  })

  it('a store that is stopped at once keeps what was typed, behind what was there', async () => {
    const { all, sent, first } = await left()
    const next = storeOn(all)
    write(next, 'size', 'S1')
    next.stop()
    first.stop()
    await vi.waitFor(() => {
      const text = all.storage.getItem(all.storage.key(0) ?? '')
      expect(text).toContain('D1')
      expect(text).toContain('S1')
    })
    // it sends nothing any more, and the next page gets the lock
    expect(sent).toHaveLength(1)
    const last = storeOn(all)
    await vi.waitFor(() => {
      expect(last.seen().waiting).toBe(2)
    })
  })

  it('all is left: what was kept does not come back', async () => {
    for (const isStopped of [true, false]) {
      const { all, sent, first } = await left()
      const next = storeOn(all)
      next.dropAll()
      if (isStopped) next.stop()
      first.dropAll()
      first.stop()
      await new Promise((done) => setTimeout(done, 50))
      expect([next.seen().unsaved, all.storage.length, sent.length]).toEqual([0, 0, 1])
    }
  })

  // In a tab that was duplicated: the first one is frozen and keeps the lock.
  it('one that is over takes nothing away of the one after it, however late it is refused', async () => {
    const { all } = await left()
    const over = storeOn(all)
    over.dropAll()
    over.stop()
    const next = storeOn(all)
    await settled()
    write(next, 'size', 'S9')
    const kept = (): string => all.storage.getItem(all.storage.key(0) ?? '') ?? ''
    expect(kept()).toContain('S9')
    await new Promise((done) => setTimeout(done, 1700))
    expect(kept()).toContain('S9')
  })
})

describe('a browser that does not keep', () => {
  it('without locks nothing is kept, not while it waits either, and it is sent all the same', async () => {
    const { all, sent } = silentRig()
    const { storage, clock, client } = all
    const keeper = createKeeper({ storage, locks: undefined, newId }, PERSON, PROJECT)
    const { createWriteStore } = await import('./write-store.ts')
    const store = createWriteStore({
      client: { ...NAMELESS, ...client },
      keeper,
      clock,
      newId,
      person: PERSON,
      project: PROJECT,
    })
    await settled()
    write(store, 'day', 'D1')
    write(store, 'size', 'S1')
    store.flush()
    expect(sent).toHaveLength(1)
    expect(store.seen().waiting).toBe(2)
    expect(storage.length).toBe(0)
  })

  it('reads what was kept before it was said that something waits there', async () => {
    const { all, sent } = silentRig()
    const store = storeOn(all)
    await settled()
    write(store, 'day', 'D1')
    store.flush()
    const name = all.storage.key(0) ?? ''
    const text = all.storage.getItem(name) ?? ''
    expect(text).not.toContain('isOverAsked')
    const before = sent.length
    const next = await loadedAgain({ ...all })
    expect(next.seen()).toMatchObject({ unsaved: 1, problems: [] })
    expect(sent.length).toBeGreaterThan(before)
    // Nor does a mark that nobody has made like this lose the others.
    all.storage.setItem(name, text.replace('"clashes"', '"isOverAsked":true,"clashes"'))
    const last = await loadedAgain({ ...all })
    expect(last.seen()).toMatchObject({ unsaved: 1, problems: [] })
  })

  it('that is full keeps no older copy: that would be sent as it was then', async () => {
    const { all } = silentRig()
    let isFull = false
    const storage = {
      getItem: (name: string) => all.storage.getItem(name),
      setItem: (name: string, text: string) => {
        if (isFull) throw new Error('full')
        all.storage.setItem(name, text)
      },
      removeItem: (name: string) => {
        all.storage.removeItem(name)
      },
    }
    const store = storeOn({ ...all, storage })
    await settled()
    write(store, 'day', 'D1')
    expect(all.storage.length).toBe(1)
    isFull = true
    write(store, 'size', 'S1')
    expect(all.storage.length).toBe(0)
    expect(store.seen().waiting).toBe(2)
  })

  it('locks that throw keep nothing back', async () => {
    const { all, sent } = silentRig()
    const request = (): never => {
      throw new Error('not here')
    }
    const store = storeOn({ ...all, locks: { ...all.locks, request } })
    write(store, 'day', 'D1')
    await settled()
    expect(sent).toHaveLength(1)
  })
})

describe('what was kept is not to be trusted', () => {
  const NAME = `qualitek:writes:${PERSON}:${PROJECT}`
  it('what cannot be read is counted, not passed over in silence', async () => {
    for (const text of ['{', '{"form":2,"queue":[]}', '[]']) {
      const { all } = silentRig()
      all.storage.setItem(NAME, text)
      expect((await loadedAgain(all)).seen().unreadable, text).toBe(1)
    }
  })

  it('one that is broken does not take the others with it, and an empty value erases nothing', async () => {
    const { all, sent } = silentRig()
    const store = storeOn(all)
    await settled()
    write(store, 'day', 'D1')
    write(store, 'size', 'S1')
    const kept = JSON.parse(all.storage.getItem(NAME) ?? '') as { queue: { cells: object[] }[] }
    const [one, two] = kept.queue
    const valueless = { ...two, cells: two?.cells.map((cell) => ({ ...cell, value: undefined })) }
    const strange = { ...one, view: 'nobody knows' }
    all.storage.setItem(
      NAME,
      JSON.stringify({ ...kept, queue: [{ what: 1 }, strange, valueless, one] }),
    )
    const next = await loadedAgain(all)
    expect(next.seen()).toMatchObject({ unreadable: 2, waiting: 1 })
    expect(next.seen().problems).toMatchObject([{ trouble: { code: 'left_open' } }])
    expect(sent.at(-1)?.changes).toEqual({ day: 'D1' })
  })
})
