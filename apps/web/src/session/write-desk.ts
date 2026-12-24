import type { WriteKit } from '../grid/write/kit.ts'
import type { WriteStores } from '../grid/write/write-stores.ts'
import type { WriteStoresOptions } from '../grid/write/write-stores.ts'
import { WRITES_KEPT } from './writes-kept.ts'
import { sayWriting } from './writing-tabs.ts'

// Where the writes of whoever is signed in are kept while they go from page to page (decision 0024, section
// 4): one for the page, made once. What writing takes is loaded when it is needed, not with the first page.

export interface DeskSeen {
  /** Null: not loaded yet. */
  readonly kit: WriteKit | null
  /** Of the person who is signed in; null also while it is asked who that is. */
  readonly stores: WriteStores | null
  /** They signed out in another tab: until it is known who is there, no table is shown. */
  readonly isOver: boolean
  /** That could not be asked: it can be tried again. */
  readonly isUnknown: boolean
  /** What writing takes could not be loaded. */
  readonly hasFailed: boolean
  /** The project whose table is on the page: it says itself what of it is not saved. */
  readonly shown: string | null
}

export interface WriteDesk {
  readonly subscribe: (listener: () => void) => () => void
  /** The same for as long as nothing has changed. */
  readonly seen: () => DeskSeen
  /** Loads what writing takes, once. Null: it could not be; asked again it is tried again. */
  readonly open: () => Promise<WriteKit | null>
  /** Who is signed in; null: nobody is, and what waits is kept for the person it is of. */
  readonly arrive: (person: string | null) => void
  /** They have signed out here: nothing of what they typed is left in any tab. */
  readonly signedOut: () => void
  /** Who the server says is there, after another tab has signed out; null: nobody could say. */
  readonly goOn: (person: string | null) => void
  /** Asks that once more. */
  readonly askAgain: () => void
  /** Told when another tab has signed out: whoever hears it asks the server who is there now. */
  readonly onOver: (ask: () => void) => () => void
  readonly show: (project: string | null) => void
  /** Whether anything may be left in this tab that is not saved; without loading anything. */
  readonly mayHaveSome: () => boolean
  /** The page is taken away. */
  readonly stop: () => void
}

export interface WriteDeskOptions {
  readonly client: WriteStoresOptions['client']
  readonly load: () => Promise<WriteKit>
}

/** Something is left in this tab from before the page was loaded. */
function hasKept(person: string): boolean {
  try {
    const start = `${WRITES_KEPT}${person}:`
    return Object.keys(window.sessionStorage).some((name) => name.startsWith(start))
  } catch {
    // A browser that keeps nothing.
    return false
  }
}

const EMPTY: DeskSeen = {
  ...{ kit: null, stores: null, isOver: false, isUnknown: false, hasFailed: false, shown: null },
}

export function createWriteDesk({ client, load }: WriteDeskOptions): WriteDesk {
  let seen = EMPTY
  let person: string | null = null
  let loading: Promise<WriteKit | null> | null = null
  let unsubscribe = (): void => undefined
  const listeners = new Set<() => void>()
  let ask = (): void => undefined

  const change = (next: Partial<DeskSeen>): void => {
    seen = { ...seen, ...next }
    for (const listener of [...listeners]) listener()
  }

  function over(): void {
    unsubscribe()
    change({ stores: null, isOver: true })
    ask()
  }
  function make(): void {
    const { kit } = seen
    if (kit === null || person === null || seen.stores !== null || seen.isOver) return
    const stores = kit.writeStoresOf(client, person)
    const unsay = sayWriting()
    const stop = stores.subscribe(over)
    unsubscribe = () => {
      stop()
      unsay()
    }
    change({ stores })
  }
  /** Not as `over`: it is known who comes, or that nobody does. */
  function leave(work: (stores: WriteStores) => void): void {
    const { stores } = seen
    unsubscribe()
    if (stores !== null) work(stores)
    person = null
    change({ stores: null, isOver: false })
  }

  const open: WriteDesk['open'] = () => {
    if (seen.kit !== null) return Promise.resolve(seen.kit)
    loading ??= load().then(
      (kit) => {
        change({ kit, hasFailed: false })
        make()
        return kit
      },
      () => {
        loading = null
        change({ hasFailed: true })
        return null
      },
    )
    return loading
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    seen: () => seen,
    open,
    arrive: (next) => {
      if (next === null) return
      if (next === person) {
        seen.stores?.signedInAgain()
        if (seen.isOver) change({ isOver: false })
      } else {
        leave((stores) => {
          stores.stop()
        })
        person = next
      }
      make()
      if (seen.kit === null && hasKept(next)) void open()
    },
    signedOut: () => {
      leave((stores) => {
        stores.signedOut()
      })
    },
    goOn: (there) => {
      if (!seen.isOver) return
      if (there !== person) {
        change({ isUnknown: there === null })
        return
      }
      change({ isOver: false })
      make()
    },
    askAgain: () => {
      change({ isUnknown: false })
      ask()
    },
    onOver: (next) => {
      ask = next
      return () => {
        if (ask === next) ask = () => undefined
      }
    },
    show: (project) => {
      if (seen.shown !== project) change({ shown: project })
    },
    mayHaveSome: () => seen.stores !== null || (person !== null && hasKept(person)),
    stop: () => {
      leave((stores) => {
        stores.stop()
      })
    },
  }
}
