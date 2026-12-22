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
// A slot is asked for once and never inside a project scope: whoever has one waits only for the
// database, and nobody in the database waits for a slot, so the two cannot wait for each other.
import { AsyncLocalStorage } from 'node:async_hooks'
import { insideProjectScope } from '@qualitek/db/query'

export interface ChangeSlotLimits {
  /** Changes at the same time, that is, connections they use. */
  readonly slots: number
  /** Changes of one key that may wait; one more is refused at once. */
  readonly queuePerKey: number
  readonly waitMs: number
}

export const CHANGE_SLOTS: ChangeSlotLimits = { slots: 3, queuePerKey: 20, waitMs: 5000 }

export interface ChangeSlots {
  /** Runs `change` in a slot of `key`; throws ChangesBusyError when none came, and nothing ran. */
  readonly run: <T>(key: string, change: () => Promise<T>) => Promise<T>
}

/** No slot in time, or too many waiting for the same key: 503 service_busy. */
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

const inSlot = new AsyncLocalStorage<true>()

interface Waiter {
  readonly key: string
  readonly enter: () => void
}

export function createChangeSlots(limits: Partial<ChangeSlotLimits> = {}): ChangeSlots {
  const { slots, queuePerKey, waitMs } = { ...CHANGE_SLOTS, ...limits }
  const taken = new Set<string>()
  /** Oldest first. */
  let waiting: readonly Waiter[] = []

  const letIn = (): void => {
    while (taken.size < slots) {
      const next = waiting.find(({ key }) => !taken.has(key))
      if (next === undefined) return
      waiting = waiting.filter((w) => w !== next)
      taken.add(next.key)
      next.enter()
    }
  }

  const enter = (key: string): Promise<void> =>
    new Promise((resolve, reject) => {
      const waiter: Waiter = {
        key,
        enter: () => {
          clearTimeout(timer)
          resolve()
        },
      }
      const timer = setTimeout(() => {
        waiting = waiting.filter((w) => w !== waiter)
        reject(new ChangesBusyError('no slot in time'))
      }, waitMs)
      waiting = [...waiting, waiter]
      letIn()
      if (waiting.filter((w) => w.key === key).length > queuePerKey) {
        clearTimeout(timer)
        waiting = waiting.filter((w) => w !== waiter)
        reject(new ChangesBusyError('too many waiting'))
      }
    })

  return {
    run: async (key, change) => {
      if (inSlot.getStore() !== undefined || insideProjectScope()) throw new NestedSlotError()
      await enter(key)
      try {
        return await inSlot.run(true, change)
      } finally {
        taken.delete(key)
        letIn()
      }
    },
  }
}
