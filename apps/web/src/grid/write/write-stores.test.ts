import { describe, expect, it } from 'vitest'
import type { ErrorCode } from '../../api/contract.ts'
import {
  createClock,
  createLocks,
  createServer,
  createStorage,
  failure,
  NAMELESS,
  newId,
  rowOfFields,
  settled,
  SPOTS,
  VIEW,
  type TestClock,
} from './test-writes.ts'
import type { WriteStore } from './write-store.ts'
import { createWriteStores, type WriteStores } from './write-stores.ts'

type Listener = (event: { readonly data: unknown }) => void

interface Tab {
  readonly stores: WriteStores
  readonly storage: Storage
  readonly clock: TestClock
  readonly page: EventTarget & { document: EventTarget & { visibilityState: string } }
  /** Records that were sent from this page: nobody answers. */
  readonly sent: readonly string[]
  /** The page is loaded again, in the same tab. */
  readonly again: (person?: string) => Tab
}

/** Tabs of one browser: each has its own storage, all hear of each other. */
function browser(): (person?: string, refusal?: ErrorCode) => Tab {
  const server = createServer()
  const locks = createLocks()
  const tabs = new Map<object, Listener[]>()
  const open = (person = 'person-1', storage = createStorage(), refusal?: ErrorCode): Tab => {
    const document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
    const page = Object.assign(new EventTarget(), { document })
    const clock = createClock()
    const sent: string[] = []
    const own = {}
    tabs.set(own, [])
    const stores = createWriteStores({
      person,
      client: {
        updateRecord: (_project, _type, record) => {
          sent.push(record)
          return refusal === undefined
            ? new Promise(() => undefined)
            : Promise.resolve(failure(refusal))
        },
        createRecord: server.create,
        ...NAMELESS,
      },
      tab: { storage, locks, newId },
      page: page as never,
      clock,
      channel: {
        postMessage: (data: unknown) => {
          if (!tabs.has(own)) throw new Error('the channel is closed')
          // Those that are there now: one that is opened by who hears it does not.
          for (const [tab, all] of [...tabs]) if (tab !== own) for (const one of all) one({ data })
        },
        addEventListener: ((_name: string, listener: Listener) => {
          tabs.get(own)?.push(listener)
        }) as never,
        close: () => {
          tabs.delete(own)
        },
      },
    })
    const again: Tab['again'] = (who = person) => {
      stores.stop()
      return open(who, storage)
    }
    return { stores, storage, clock, page, sent, again }
  }
  return (person, refusal) => open(person, createStorage(), refusal)
}
const row = rowOfFields('r1', 1, { no: 'r1' })
const at = { view: VIEW, record: 'r1', spot: SPOTS.day, row }
const write = (store: WriteStore): void => {
  store.write(at, { text: 'D1', value: 'D1' })
}
const isHeldBack = (page: EventTarget): boolean =>
  !page.dispatchEvent(new Event('beforeunload', { cancelable: true }))

describe('the writes of a person in this tab', () => {
  it('has one store for each project, and holds the page back while something is unsaved', async () => {
    const { stores, page } = browser()()
    const [one, other] = [stores.of('p1'), stores.of('p2')]
    await settled()
    expect(stores.of('p1')).toBe(one)
    expect(other).not.toBe(one)
    expect(isHeldBack(page)).toBe(false)
    write(other)
    expect(stores.unsaved()).toBe(1)
    expect(isHeldBack(page)).toBe(true)
    stores.stop()
    expect(isHeldBack(page)).toBe(false)
  })

  it('keeps the text of the open cell when the page is hidden or left', async () => {
    for (const how of ['hidden', 'left']) {
      const { stores, storage, page } = browser()()
      const store = stores.of('p1')
      await settled()
      store.open(at)
      store.type('half')
      expect(isHeldBack(page)).toBe(true)
      page.document.dispatchEvent(new Event('visibilitychange'))
      expect(storage.getItem(storage.key(0) ?? '')).not.toContain('half')
      if (how === 'left') page.dispatchEvent(new Event('pagehide'))
      else {
        page.document.visibilityState = 'hidden'
        page.document.dispatchEvent(new Event('visibilitychange'))
      }
      expect(storage.getItem(storage.key(0) ?? ''), how).toContain('half')
    }
  })

  it('who signs out leaves nothing in any tab, and nothing of anybody; who does not keeps theirs', async () => {
    const open = browser()
    const [here, there, somebody] = [open(), open(), open('person-2')]
    for (const tab of [here, there, somebody]) {
      const store = tab.stores.of('p1')
      await settled()
      write(store)
      // of a project that is not open now
      tab.storage.setItem(`qualitek:writes:person-1:p9`, 'x')
      // of somebody who was at this computer before
      tab.storage.setItem(`qualitek:writes:person-3:p1`, 'x')
      tab.storage.setItem('something else', 'x')
    }
    here.stores.signedOut()
    for (const tab of [here, there]) {
      expect(tab.stores.unsaved()).toBe(0)
      expect(tab.storage.length).toBe(1)
      expect(tab.storage.key(0)).toBe('something else')
    }
    expect(somebody.stores.unsaved()).toBe(1)
    expect(somebody.storage.length).toBe(4)
  })

  it('who signs out twice, or after it has stopped, leaves nothing either', async () => {
    const { stores, storage } = browser()()
    const store = stores.of('p1')
    await settled()
    write(store)
    stores.stop()
    expect(storage.length).toBe(1)
    stores.signedOut()
    expect(storage.length).toBe(0)
    // somebody else has begun in this tab: that is not of the one who has left
    storage.setItem('qualitek:writes:person-2:p1', 'x')
    stores.signedOut()
    expect(storage.length).toBe(1)
  })

  it('the text is gone also when the other tabs cannot be told', () => {
    const storage = createStorage()
    const keptThen: number[] = []
    const channel = {
      postMessage: () => {
        keptThen.push(storage.length)
        throw new Error('not here')
      },
      ...{ addEventListener: () => undefined, close: () => undefined },
    }
    const stores = createWriteStores({
      ...{ person: 'person-1', client: createServer() as never, channel, clock: createClock() },
      tab: { storage, locks: createLocks(), newId },
      page: Object.assign(new EventTarget(), { document: new EventTarget() }) as never,
    })
    storage.setItem('qualitek:writes:person-1:p1', 'x')
    stores.signedOut()
    expect([keptThen, storage.length]).toEqual([[0], 0])
  })

  it('that only stops, because somebody else signed in, stays kept', async () => {
    const { stores, storage } = browser()()
    const store = stores.of('p1')
    await settled()
    write(store)
    stores.stop()
    expect(storage.getItem('qualitek:writes:person-1:p1')).toContain('D1')
  })
})

describe('the writes of a person are over', () => {
  /** As the page does it: the same person goes on with new ones, in the same tab. */
  const goingOn = (tab: Tab): { readonly tabs: Tab[] } => {
    const tabs = [tab]
    tab.stores.subscribe(() => {
      tabs.push(tab.again())
    })
    return { tabs }
  }

  it('by signing out in another tab: it is said, and who is signed in again goes on with new ones', async () => {
    const open = browser()
    const [here, there] = [open(), open()]
    const old = there.stores.of('p1')
    await settled()
    write(old)
    const { tabs } = goingOn(there)
    expect(there.stores.isEnded()).toBe(false)
    here.stores.signedOut()
    expect([there.stores.isEnded(), tabs.length, there.storage.length]).toEqual([true, 2, 0])

    // The old one does not look as if it saved anything.
    write(old)
    expect(old.seen()).toMatchObject({ halted: 'ended', waiting: 0, unsaved: 0 })
    expect(there.stores.of('p1')).toBe(old)

    const next = tabs[1] ?? there
    const store = next.stores.of('p1')
    await settled()
    write(store)
    expect(next.stores.isEnded()).toBe(false)
    expect(store.seen()).toMatchObject({ halted: null, waiting: 1 })
    expect([next.sent, there.sent]).toEqual([['r1'], ['r1']])
    expect(next.storage.getItem('qualitek:writes:person-1:p1')).toContain('D1')
    expect(isHeldBack(next.page)).toBe(true)
    const again = here.again()
    const elsewhere = again.stores.unsavedElsewhere()
    await again.clock.pass(1000)
    expect(await elsewhere).toBe(1)
  })

  it('by signing out here: said last, the new ones do not hear of it', () => {
    const open = browser()
    const here = open()
    const { tabs } = goingOn(here)
    here.stores.signedOut()
    here.stores.signedOut()
    expect(tabs.map(({ stores }) => stores.isEnded())).toEqual([true, false])
  })

  it('is said once, and to nobody who does not listen any more', () => {
    const { stores } = browser()()
    const heard: string[] = []
    stores.subscribe(() => heard.push('one'))
    stores.subscribe(() => heard.push('two'))()
    expect(stores.isEnded()).toBe(false)
    stores.stop()
    expect([heard, stores.isEnded()]).toEqual([['one'], true])
    stores.stop()
    stores.signedOut()
    expect([heard, stores.isEnded()]).toEqual([['one'], true])
  })

  it('no project is opened then: nothing goes, nothing is kept, and it is seen', async () => {
    for (const how of ['signedOut', 'stop'] as const) {
      const { stores, storage, page, sent } = browser()()
      stores.of('p1')
      await settled()
      stores[how]()
      // of the same person: another page of theirs may be sending it
      storage.setItem('qualitek:writes:person-1:p2', 'x')
      const store = stores.of('p2')
      expect(store.seen().halted, how).toBe('ended')
      expect(stores.of('p2')).toBe(store)
      await settled()
      store.open(at)
      store.type('secret')
      write(store)
      page.dispatchEvent(new Event('pagehide'))
      store.flush()
      await settled()
      expect(store.seen(), how).toMatchObject({ halted: 'ended', unsaved: 0 })
      expect([sent, storage.length], how).toEqual([[], 1])
      expect(storage.getItem('qualitek:writes:person-1:p2')).toBe('x')
    }
  })
})

describe('what signing out would lose', () => {
  it('counts what is kept of the own projects that are not open since the page was loaded', async () => {
    const tab = browser()()
    const first = tab.stores.of('p1')
    await settled()
    write(first)
    first.open({ ...at, spot: SPOTS.size })
    first.type('half')
    const { stores, page, storage } = tab.again()
    // nothing is open yet, then another project
    expect(stores.unsaved()).toBe(2)
    stores.of('p2')
    await settled()
    expect([stores.unsaved(), isHeldBack(page)]).toEqual([2, true])
    // opened: counted once, before it is read and after
    const opened = stores.of('p1')
    expect([opened.seen().unsaved, stores.unsaved()]).toEqual([0, 2])
    await settled()
    expect([opened.seen().unsaved, stores.unsaved()]).toEqual([2, 2])
    stores.signedOut()
    expect([stores.unsaved(), storage.length]).toEqual([0, 0])
  })

  it('says nothing of what somebody else has left here', async () => {
    const tab = browser()()
    const store = tab.stores.of('p1')
    await settled()
    write(store)
    const { stores, page } = tab.again('person-2')
    expect([stores.unsaved(), isHeldBack(page)]).toEqual([0, false])
  })

  it('counts what cannot be read as one, and an open cell without a text as none', async () => {
    const tab = browser()()
    const store = tab.stores.of('p1')
    await settled()
    store.open(at)
    const { stores, storage } = tab.again()
    expect(stores.unsaved()).toBe(0)
    storage.setItem('qualitek:writes:person-1:p2', '{')
    expect(stores.unsaved()).toBe(1)
  })
})

describe('where it is that something is unsaved', () => {
  it('is said by project, of those that were not opened too', async () => {
    const tab = browser()()
    for (const project of ['p1', 'p2']) write(tab.stores.of(project))
    await settled()
    const { stores } = tab.again()
    stores.of('p3')
    stores.of('p2')
    await settled()
    expect([...stores.unsavedIn()].toSorted()).toEqual([
      ['p1', 1],
      ['p2', 1],
    ])
    stores.of('p2').dropAll()
    expect([...stores.unsavedIn()]).toEqual([['p1', 1]])
    expect(stores.unsaved()).toBe(1)
  })

  it('is told whenever it may be another number', async () => {
    const { stores } = browser()()
    let heard = 0
    const stop = stores.watch(() => {
      heard += 1
    })
    const store = stores.of('p1')
    await settled()
    const before = heard
    write(store)
    expect(heard).toBeGreaterThan(before)
    stop()
    const after = heard
    write(stores.of('p2'))
    expect(heard).toBe(after)
  })
})

describe('the same person is signed in again', () => {
  it('what had stopped with the session goes on; what waits for an answer of theirs does not', async () => {
    for (const code of ['not_authenticated', 'person_changed', 'project_archived'] as const) {
      const tab = browser()(undefined, code)
      const store = tab.stores.of('p1')
      await settled()
      write(store)
      await settled()
      expect(store.seen().halted, code).not.toBeNull()
      expect(tab.sent).toHaveLength(1)
      tab.stores.signedInAgain()
      await settled()
      expect(tab.sent, code).toHaveLength(code === 'project_archived' ? 1 : 2)
    }
  })
})

describe('what waits in the other tabs', () => {
  const answerIn = async ({ stores, clock }: Tab): Promise<number> => {
    const asked = stores.unsavedElsewhere()
    await clock.pass(1000)
    return asked
  }

  it('is counted, and holds back only the page it is in', async () => {
    const open = browser()
    const [here, there, third] = [open(), open(), open()]
    for (const { stores } of [there, third]) {
      const store = stores.of('p1')
      await settled()
      write(store)
    }
    // there it is of a project that is not open since the page was loaded
    const later = there.again()
    expect(await answerIn(here)).toBe(2)
    expect(await answerIn(later)).toBe(1)
    expect([here.stores.unsaved(), isHeldBack(here.page)]).toEqual([0, false])
    // asked twice at once: each has its own answer
    const both = [here.stores.unsavedElsewhere(), here.stores.unsavedElsewhere()]
    await here.clock.pass(1000)
    expect(await Promise.all(both)).toEqual([2, 2])
  })

  it('of somebody else is not told: neither theirs, nor what this person has left there', async () => {
    const open = browser()
    const [here, somebody, left] = [open(), open('person-2'), open()]
    for (const { stores } of [somebody, left]) {
      const store = stores.of('p1')
      await settled()
      write(store)
    }
    left.again('person-2')
    expect(await answerIn(here)).toBe(0)
  })

  it('is none when nobody can be asked any more', async () => {
    const here = browser()()
    here.stores.stop()
    expect(await answerIn(here)).toBe(0)
  })
})
