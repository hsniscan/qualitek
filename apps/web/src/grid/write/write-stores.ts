import type { RecordsClient } from '../../api/records-client.ts'
import { createKeeper, forgetKept, type TabParts } from './keeper.ts'
import { createWriteStore, type Clock, type WriteStore } from './write-store.ts'

// The writes of one person in this tab, one store for each project (decision 0024, section 4): a person
// who goes to another project goes on being saved in the first. It also says when the page is not to be
// left, and tells the other tabs that the person has signed out.

const CHANNEL = 'qualitek:writes'

export interface TabWindow extends Pick<Window, 'addEventListener' | 'removeEventListener'> {
  readonly document: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>
}

export interface WriteStoresOptions {
  readonly client: Pick<RecordsClient, 'createRecord' | 'updateRecord'>
  readonly person: string
  readonly tab: Omit<TabParts, 'storage'> & { readonly storage: Storage | undefined }
  readonly page: TabWindow
  /** Undefined where the browser gives none. */
  readonly channel: Pick<BroadcastChannel, 'postMessage' | 'addEventListener' | 'close'> | undefined
  readonly clock: Clock
}

export interface WriteStores {
  readonly of: (project: string) => WriteStore
  /** Cells that signing out, or closing the tab, would lose: the person is asked first. */
  readonly unsaved: () => number
  /**
   * They signed out, here: what they typed is left in no tab, and in this one nothing of anybody: the
   * computer may be one that several people use.
   */
  readonly signedOut: () => void
  /** Somebody else is signed in, or nobody: what waits stays kept for the person it is of. */
  readonly stop: () => void
}

export function createWriteStores(options: WriteStoresOptions): WriteStores {
  const { client, person, tab, page, channel, clock } = options
  let stores: ReadonlyMap<string, WriteStore> = new Map()
  const each = (work: (store: WriteStore) => void): void => {
    for (const store of stores.values()) work(store)
  }
  const unsaved = (): number =>
    [...stores.values()].reduce((sum, store) => sum + store.seen().unsaved, 0)

  const flush = (): void => {
    each((store) => {
      store.flush()
    })
  }
  const whenHidden = (): void => {
    if (page.document.visibilityState === 'hidden') flush()
  }
  const whenOnline = (): void => {
    each((store) => {
      store.wake()
    })
  }
  const beforeLeaving = (event: Event): void => {
    if (unsaved() > 0) event.preventDefault()
  }

  function forget(): void {
    each((store) => {
      store.dropAll()
    })
    stop()
    try {
      if (tab.storage !== undefined) forgetKept(tab.storage)
    } catch {
      // A browser that keeps nothing has nothing to forget.
    }
  }
  function stop(): void {
    each((store) => {
      store.stop()
    })
    page.removeEventListener('beforeunload', beforeLeaving)
    page.removeEventListener('pagehide', flush)
    page.removeEventListener('online', whenOnline)
    page.document.removeEventListener('visibilitychange', whenHidden)
    channel?.close()
  }

  page.addEventListener('beforeunload', beforeLeaving)
  page.addEventListener('pagehide', flush)
  page.addEventListener('online', whenOnline)
  page.document.addEventListener('visibilitychange', whenHidden)
  channel?.addEventListener('message', ({ data }: MessageEvent<unknown>) => {
    if (data === person) forget()
  })

  return {
    of: (project) => {
      const there = stores.get(project)
      if (there !== undefined) return there
      const keeper = createKeeper(tab, person, project)
      const { newId } = tab
      const store = createWriteStore({ client, person, project, keeper, clock, newId })
      stores = new Map([...stores, [project, store]])
      return store
    },
    unsaved,
    signedOut: () => {
      channel?.postMessage(person)
      forget()
    },
    stop,
  }
}

const browserPart = <T>(read: () => T | undefined): T | undefined => {
  try {
    return read()
  } catch {
    // Closed by the settings of the browser.
    return undefined
  }
}

/** With the parts of the browser the page runs in. */
export const writeStoresOf = (client: WriteStoresOptions['client'], person: string): WriteStores =>
  createWriteStores({
    ...{ client, person, page: window },
    tab: {
      storage: browserPart(() => window.sessionStorage),
      locks: browserPart(() => (navigator as Partial<Navigator>).locks),
      newId: () => crypto.randomUUID(),
    },
    channel: browserPart(() => new BroadcastChannel(CHANNEL)),
    clock: {
      now: () => Date.now(),
      after: (ms, run) => {
        const timer = setTimeout(run, ms)
        return () => {
          clearTimeout(timer)
        }
      },
    },
  })
