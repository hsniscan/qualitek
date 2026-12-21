// Bounds how many expensive tasks (password hashes) run at once, with a bounded wait queue.

export class SemaphoreFullError extends Error {
  override readonly name = 'SemaphoreFullError'
}

export interface SemaphoreOptions {
  /** Tasks allowed to run at the same time. */
  readonly concurrency: number
  /** Tasks allowed to wait; one more is rejected with SemaphoreFullError. */
  readonly queueLimit: number
}

export interface Semaphore {
  readonly run: <T>(task: () => Promise<T>) => Promise<T>
}

export function createSemaphore({ concurrency, queueLimit }: SemaphoreOptions): Semaphore {
  let active = 0
  // Resolvers of the waiting tasks, oldest first. Mutable on purpose: a queue owned by the closure.
  const waiting: (() => void)[] = []

  const release = (): void => {
    const next = waiting.shift()
    if (next === undefined) active -= 1
    else next() // the slot passes straight to the next waiting task
  }

  const acquire = async (): Promise<void> => {
    if (active < concurrency) {
      active += 1
      return
    }
    if (waiting.length >= queueLimit) throw new SemaphoreFullError('queue full')
    await new Promise<void>((resolve) => waiting.push(resolve))
  }

  return {
    run: async <T>(task: () => Promise<T>): Promise<T> => {
      await acquire()
      try {
        return await task()
      } finally {
        release()
      }
    },
  }
}
