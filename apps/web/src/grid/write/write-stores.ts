import { z } from 'zod/mini'
import {
  createKeeper,
  forgetKept,
  keptCells,
  KEEPS_NOTHING,
  type Keeper,
  type TabParts,
} from './keeper.ts'
import { createWriteStore, type Clock, type WriteClient, type WriteStore } from './write-store.ts'

// The writes of one person in this tab, one store for each project (decision 0024, section 4): a person
// who goes to another project goes on being saved in the first. It also says when the page is not to be
// left, and tells the other tabs that the person has signed out. Then, as after `stop`, it is over: whoever
// is signed in afterwards, also the same person, gets new ones.

const CHANNEL = 'qualitek:writes'
/** Nobody knows how many tabs there are: this long their answers are waited for. */
const ANSWERS_MS = 300

/** What the tabs of one browser say to each other: never what was typed, only how many cells. */
const message = z.union([
  z.object({ is: z.literal('signed_out'), person: z.string() }),
  z.object({ is: z.literal('how_many'), person: z.string(), question: z.string() }),
  z.object({
    ...{ is: z.literal('so_many'), person: z.string(), question: z.string() },
    cells: z.number().check(z.minimum(0)),
  }),
])
type Message = z.infer<typeof message>

export interface TabWindow extends Pick<Window, 'addEventListener' | 'removeEventListener'> {
  readonly document: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>
}

export interface WriteStoresOptions {
  readonly client: WriteClient
  readonly person: string
  readonly tab: Omit<TabParts, 'storage'> & { readonly storage: Storage | undefined }
  readonly page: TabWindow
  /** Undefined where the browser gives none. */
  readonly channel: Pick<BroadcastChannel, 'postMessage' | 'addEventListener' | 'close'> | undefined
  readonly clock: Clock
}

export interface WriteStores {
  /** Once it is over: one that takes nothing, and says so (`halted`). */
  readonly of: (project: string) => WriteStore
  /** They signed out, here or in another tab, or it was stopped: for good, `resume` does not help. */
  readonly isEnded: () => boolean
  /** Told once, when it is over. New ones may be opened then, at once. */
  readonly subscribe: (listener: () => void) => () => void
  /**
   * Cells that signing out, or closing the tab, would lose: the person is asked first. Also of projects
   * that were not opened since the page was loaded.
   */
  readonly unsaved: () => number
  /** So many records are still to come back that they have asked for: what waits its turn is not done after that. */
  readonly returning: () => number
  /** The same by project: the person is told where they are, for nothing is sent of one that is not open. */
  readonly unsavedIn: () => ReadonlyMap<string, number>
  /** Told whenever those may be others. */
  readonly watch: (listener: () => void) => () => void
  /** Cells of this person in the other tabs: signing out here loses those too, closing this tab does not. */
  readonly unsavedElsewhere: () => Promise<number>
  /**
   * They signed out, here: what they typed is left in no tab, and in this one nothing of anybody: the
   * computer may be one that several people use. After `stop` the other tabs are not told any more.
   */
  readonly signedOut: () => void
  /** The session had ended, or was somebody else's, and is of this person again: what waited goes on. */
  readonly signedInAgain: () => void
  /** Somebody else is signed in, or nobody: what waits stays kept for the person it is of. */
  readonly stop: () => void
}

export function createWriteStores(options: WriteStoresOptions): WriteStores {
  const { client, person, tab, page, channel, clock } = options
  let stores: ReadonlyMap<string, WriteStore> = new Map()
  const each = (work: (store: WriteStore) => void): void => {
    for (const store of stores.values()) work(store)
  }
  /** What a project gets that is opened when it is over. */
  let ended: WriteStore | undefined
  const listeners = new Set<() => void>()
  let isStopped = false
  let isForgotten = false
  /** By question: the cells of the tabs that have answered it. */
  let answers: ReadonlyMap<string, number> = new Map()

  function unsavedIn(): ReadonlyMap<string, number> {
    const kept = [...keptCells(tab.storage, person)].filter(
      ([project]) => stores.get(project)?.isRead() !== true,
    )
    const all = new Map(kept)
    for (const [project, store] of stores)
      all.set(project, (all.get(project) ?? 0) + store.seen().unsaved)
    return new Map([...all].filter(([, cells]) => cells > 0))
  }
  const unsaved = (): number => [...unsavedIn().values()].reduce((sum, cells) => sum + cells, 0)
  const returning = (): number =>
    [...stores.values()].reduce((sum, store) => sum + store.seen().returning, 0)
  const watchers = new Set<() => void>()
  const tellWatchers = (): void => {
    for (const watcher of [...watchers]) watcher()
  }
  const tell = (said: Message): void => {
    try {
      channel?.postMessage(said)
    } catch {
      // The channel is closed: nobody can be told.
    }
  }
  function unsavedElsewhere(): Promise<number> {
    if (isStopped || channel === undefined) return Promise.resolve(0)
    const question = tab.newId()
    answers = new Map([...answers, [question, 0]])
    return new Promise((resolve) => {
      clock.after(ANSWERS_MS, () => {
        resolve(answers.get(question) ?? 0)
        answers = new Map([...answers].filter(([other]) => other !== question))
      })
      tell({ is: 'how_many', person, question })
    })
  }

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
    if (unsaved() + returning() > 0) event.preventDefault()
  }

  function forget(): void {
    isForgotten = true
    each((store) => {
      store.dropAll()
    })
    stopHere()
    try {
      if (tab.storage !== undefined) forgetKept(tab.storage)
    } catch {
      // A browser that keeps nothing has nothing to forget.
    }
  }
  function stopHere(): void {
    isStopped = true
    each((store) => {
      store.stop()
    })
    page.removeEventListener('beforeunload', beforeLeaving)
    page.removeEventListener('pagehide', flush)
    page.removeEventListener('online', whenOnline)
    page.document.removeEventListener('visibilitychange', whenHidden)
  }
  /** The last of all: new ones that are opened now are not to hear that this person has signed out. */
  function sayEnded(): void {
    channel?.close()
    const told = [...listeners]
    listeners.clear()
    for (const listener of told) listener()
  }
  function hear({ data }: MessageEvent<unknown>): void {
    const { data: said } = message.safeParse(data)
    if (said?.person !== person) return
    if (said.is === 'signed_out') {
      forget()
      sayEnded()
    } else if (said.is === 'how_many') {
      const cells = unsaved()
      if (cells > 0) tell({ is: 'so_many', person, question: said.question, cells })
    } else {
      const before = answers.get(said.question)
      if (before !== undefined)
        answers = new Map([...answers, [said.question, before + said.cells]])
    }
  }

  page.addEventListener('beforeunload', beforeLeaving)
  page.addEventListener('pagehide', flush)
  page.addEventListener('online', whenOnline)
  page.document.addEventListener('visibilitychange', whenHidden)
  channel?.addEventListener('message', hear)

  const storeWith = (project: string, keeper: Keeper): WriteStore =>
    createWriteStore({ client, person, project, keeper, clock, newId: tab.newId })
  /** Not among the others: it knows nothing of what is kept of its project. */
  function endedOf(project: string): WriteStore {
    ended ??= storeWith(project, KEEPS_NOTHING)
    ended.stop()
    return ended
  }

  return {
    of: (project) => {
      const there = stores.get(project)
      if (there !== undefined) return there
      if (isStopped) return endedOf(project)
      const store = storeWith(project, createKeeper(tab, person, project))
      stores = new Map([...stores, [project, store]])
      store.subscribe(tellWatchers)
      return store
    },
    isEnded: () => isStopped,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    unsaved,
    returning,
    unsavedIn,
    watch: (listener) => {
      watchers.add(listener)
      return () => {
        watchers.delete(listener)
      }
    },
    unsavedElsewhere,
    signedInAgain: () => {
      each((store) => {
        const { halted } = store.seen()
        if (halted === 'signed_out' || halted === 'person_changed') store.resume()
      })
    },
    signedOut: () => {
      // Once: whatever is kept here afterwards is of the next person.
      if (isForgotten) return
      forget()
      tell({ is: 'signed_out', person })
      sayEnded()
    },
    stop: () => {
      stopHere()
      sayEnded()
    },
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
