import { describe, expect, it } from 'vitest'
import {
  createClock,
  createLocks,
  createServer,
  createStorage,
  newId,
  rowOfFields,
  settled,
  SPOTS,
  VIEW,
} from './test-writes.ts'
import type { WriteStore } from './write-store.ts'
import { createWriteStores, type WriteStores } from './write-stores.ts'

type Listener = (event: { readonly data: unknown }) => void

/** Tabs of one browser: each has its own storage, all hear of each other. */
function browser(): (person?: string) => {
  readonly stores: WriteStores
  readonly storage: Storage
  readonly page: EventTarget & { document: EventTarget & { visibilityState: string } }
} {
  const server = createServer()
  const locks = createLocks()
  const tabs = new Map<object, Listener[]>()
  return (person = 'person-1') => {
    const storage = createStorage()
    const document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
    const page = Object.assign(new EventTarget(), { document })
    const own = {}
    tabs.set(own, [])
    const stores = createWriteStores({
      person,
      client: { updateRecord: () => new Promise(() => undefined), createRecord: server.create },
      tab: { storage, locks, newId },
      page: page as never,
      clock: createClock(),
      channel: {
        postMessage: (data: unknown) => {
          for (const [tab, all] of tabs) if (tab !== own) for (const one of all) one({ data })
        },
        addEventListener: ((_name: string, listener: Listener) => {
          tabs.get(own)?.push(listener)
        }) as never,
        close: () => {
          tabs.delete(own)
        },
      },
    })
    return { stores, storage, page }
  }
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

  it('that only stops, because somebody else signed in, stays kept', async () => {
    const { stores, storage } = browser()()
    const store = stores.of('p1')
    await settled()
    write(store)
    stores.stop()
    expect(storage.getItem('qualitek:writes:person-1:p1')).toContain('D1')
  })
})
