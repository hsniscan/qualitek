// The connections of the pool that changes may use (decision 0018 §3): changes of people, roles,
// packages, accounts and projects. Their database functions lock for themselves and wait for their
// turn in the database, with a connection in their hand; enough of them behind one long write would
// take the whole pool from everybody else. So a change asks for a slot before it asks for a
// connection. Whoever finds none waits here, in memory.
//
// One slot for a key (a project, a company account, a person) and CHANGE_SLOTS in all. The changes of
// one project pass the database one at a time anyway, and while they wait for each other the other
// companies get in: whose key is taken is passed over.
//
// A slot is given before anybody knows whether the person may do what they ask: that question needs
// a connection. So what one person can do to the others is bounded here. A person has one change
// under way and a queue of their own, all keys together, and people take turns: a change that waits
// is passed by every other person at most once. Otherwise somebody who is about to be taken out of a project could keep its queue
// full, with requests that are all refused in the end, and never be taken out. There is no limit
// for all people together: it would be one more queue that a few of them can fill for the rest.
//
// A slot is asked for once and never inside a project scope: whoever has one waits only for the
// database, and nobody in the database waits for a slot, so the two cannot wait for each other. The one
// exception is a queue whose holder has no connection while it waits for a slot (`outer`): that order
// is never turned round either, because whoever has a slot cannot ask for a place in the queue.
import { AsyncLocalStorage } from 'node:async_hooks'
import { insideProjectScope } from '@qualitek/db/query'

export interface ChangeSlotLimits {
  /** Changes at the same time, that is, connections they use. */
  readonly slots: number
  /** Changes of one person that may wait, all keys together; one more is refused at once. */
  readonly queuePerPerson: number
  readonly waitMs: number
  /** A queue in front of the slots: whoever is let in may ask for slots, one after the other. */
  readonly outer?: true
}

export const CHANGE_SLOTS: ChangeSlotLimits = { slots: 3, queuePerPerson: 20, waitMs: 5000 }

/** What a change is about and whose it is; two ids of one shape, so they are named. */
export interface ChangeOf {
  readonly key: string
  /** The user of the session, never one that the request names. */
  readonly person: string
}

export interface ChangeSlots {
  /** Runs `change` in a slot; throws ChangesBusyError when none came, and then nothing ran. */
  readonly run: <T>(of: ChangeOf, change: () => Promise<T>) => Promise<T>
}

/** No slot in time, or the person has too many changes waiting or under way: 503 service_busy. */
export class ChangesBusyError extends Error {
  override readonly name = 'ChangesBusyError'
}

/** A change that asks for a second slot, or for one while it may hold a connection. */
export class NestedSlotError extends Error {
  override readonly name = 'NestedSlotError'
  constructor() {
    super('a slot for a change was asked for inside a change or a project scope')
  }
}

const holding = new AsyncLocalStorage<'outer' | 'slot'>()

interface Waiter extends ChangeOf {
  /** How many had been let in when it came. */
  readonly came: number
  readonly enter: () => void
}

export function createChangeSlots(limits: Partial<ChangeSlotLimits> = {}): ChangeSlots {
  const { slots, queuePerPerson, waitMs, outer = false } = { ...CHANGE_SLOTS, ...limits }
  let running: readonly ChangeOf[] = []
  /** Oldest first. */
  let waiting: readonly Waiter[] = []
  /** Counts whoever is let in. */
  let entries = 0
  /** The entry at which a person was last let in; kept while they have anything here. */
  const lastEntry = new Map<string, number>()

  const mayRun = ({ key, person }: ChangeOf): boolean =>
    !running.some((r) => r.key === key || r.person === person)
  const waitingOf = (person: string): number => waiting.filter((w) => w.person === person).length

  /**
   * Of those who may run: whose turn is longest ago, then the oldest. For somebody who has nothing
   * else here that is the moment they came, just before whoever was let in last. Not "never": people
   * who come again and again with one change each would then always be first, and somebody's second
   * change would never have its turn.
   */
  const nextWaiter = (): Waiter | undefined => {
    const since = ({ person, came }: Waiter): number => lastEntry.get(person) ?? came - 0.5
    return waiting.filter(mayRun).toSorted((a, b) => since(a) - since(b))[0]
  }

  const letIn = (): void => {
    while (running.length < slots) {
      const next = nextWaiter()
      if (next === undefined) return
      waiting = waiting.filter((w) => w !== next)
      running = [...running, next]
      entries += 1
      lastEntry.set(next.person, entries)
      next.enter()
    }
  }

  /** Somebody of whom nothing is left here is new when they come again; or they would add up. */
  const forget = (person: string): void => {
    if (waitingOf(person) === 0 && !running.some((r) => r.person === person)) {
      lastEntry.delete(person)
    }
  }

  /** Resolves to what gives the slot back. */
  const enter = (of: ChangeOf): Promise<() => void> =>
    new Promise((resolve, reject) => {
      const giveUp = (why: string): void => {
        clearTimeout(timer)
        waiting = waiting.filter((w) => w !== waiter)
        forget(of.person)
        reject(new ChangesBusyError(why))
      }
      const waiter: Waiter = {
        ...of,
        came: entries,
        enter: () => {
          clearTimeout(timer)
          resolve(() => {
            running = running.filter((r) => r !== waiter)
            letIn()
            forget(of.person)
          })
        },
      }
      const timer = setTimeout(giveUp, waitMs, 'no slot in time')
      waiting = [...waiting, waiter]
      letIn()
      if (waitingOf(of.person) > queuePerPerson) giveUp('too many waiting')
    })

  return {
    run: async (of, change) => {
      const has = holding.getStore()
      const nested = has === 'slot' || (has === 'outer' && outer)
      if (nested || insideProjectScope()) throw new NestedSlotError()
      const leave = await enter(of)
      try {
        return await holding.run(outer ? 'outer' : 'slot', change)
      } finally {
        leave()
      }
    },
  }
}
