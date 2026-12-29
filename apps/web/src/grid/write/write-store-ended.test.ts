import { describe, expect, it } from 'vitest'
import { firstOf, held, problemsOf, stored, type Held } from './test-held.ts'
import { failure, settled, SPOTS, storeOn } from './test-writes.ts'

// A queue that is over (decision 0024, section 4): the person has signed out, or somebody else is signed
// in. It takes nothing more, and it says so: what is typed into it would never be saved.

const MINUTE = 60_000

const ENDS = {
  'signed out': ({ store }: Held): void => {
    store.dropAll()
    store.stop()
  },
  stopped: ({ store }: Held): void => {
    store.stop()
  },
} as const

const everything = ({ store, at, write }: Held): void => {
  write('r1', 'day', 'late')
  store.refuse(at('r2', 'day'), 'late', { code: 'pattern' })
  store.create({ view: at('r1', 'day').view, record: 'n1' }, [
    { spot: SPOTS.no, text: 'late', value: 'late' },
  ])
  store.open(at('r3', 'day'))
  store.type('late')
  store.leave('log')
}

describe('a queue that is over', () => {
  it.each(Object.entries(ENDS))(
    '%s: takes nothing, and does not look as if it did',
    async (_, end) => {
      const all = await held()
      const { store, calls, clock, storage } = all
      end(all)
      everything(all)
      store.resume()
      store.wake()
      everything(all)
      store.flush()
      await clock.pass(MINUTE)
      expect(store.seen()).toMatchObject({ halted: 'ended', waiting: 0, unsaved: 0, problems: [] })
      expect(store.seen().cellAt('r1', SPOTS.day)).toBeUndefined()
      expect([calls.length, storage.length]).toEqual([0, 0])
    },
  )

  it('sends nothing of what still waited, whatever is asked of it; that is kept as it was', async () => {
    const { store, calls, clock, storage, write } = await held()
    write('r1', 'size', 'bad')
    await calls[0]?.answer()
    const refused = firstOf(store)
    // two on their way, one behind them
    for (const id of ['r1', 'r2', 'r3']) write(id, 'day', 'D')
    expect(calls).toHaveLength(3)
    store.stop()
    const kept = storage.getItem(storage.key(0) ?? '')
    expect(kept).toContain('"r3"')
    await calls[1]?.answer()
    store.retry(refused)
    store.drop(refused)
    store.wake()
    store.resume()
    store.flush()
    await clock.pass(MINUTE)
    expect(calls).toHaveLength(3)
    expect(store.seen()).toMatchObject({ halted: 'ended', waiting: 3, unsaved: 4 })
    expect(storage.getItem(storage.key(0) ?? '')).toBe(kept)
  })

  it('left before it was known what was kept: what is typed then does not stay in the tab', async () => {
    const all = await held()
    const store = storeOn(all)
    store.dropAll()
    store.stop()
    store.write(all.at('r1', 'day'), { text: 'late', value: 'late' })
    await settled()
    expect([store.seen().halted, store.seen().unsaved, all.storage.length]).toEqual(['ended', 0, 0])
  })

  it('shows nothing of what was typed: somebody else may be looking', async () => {
    for (const isKnown of [true, false]) {
      const { store, calls, write } = await held()
      write('r1', 'day', 'D1')
      if (isKnown) await calls[0]?.answer(failure('person_changed'))
      store.stop()
      expect(store.seen().cellAt('r1', SPOTS.day)).toBeUndefined()
      expect([store.seen().halted, store.seen().unsaved]).toEqual(['ended', 1])
    }
  })

  it('tells its listeners, and stays over when all of it is left afterwards', async () => {
    const { store } = await held()
    const heard: unknown[] = []
    store.subscribe(() => heard.push(store.seen().halted))
    store.stop()
    store.dropAll()
    expect(heard).toEqual(['ended', 'ended'])
  })

  it('left for good while the same person goes on: what is typed then is saved', async () => {
    const { store, server, write, last } = await held()
    store.dropAll()
    write('r1', 'day', 'D1')
    await last().answer()
    expect([stored(server, 'r1', 'day'), problemsOf(store)]).toEqual(['D1', []])
  })
})
