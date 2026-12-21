import { describe, expect, it } from 'vitest'
import { createSemaphore, SemaphoreFullError } from './semaphore.ts'

const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

describe('createSemaphore', () => {
  it('runs at most `concurrency` tasks at once and queues the rest in order', async () => {
    const semaphore = createSemaphore({ concurrency: 2, queueLimit: 10 })
    let running = 0
    let peak = 0
    const order: number[] = []
    const task = (n: number) => async (): Promise<number> => {
      running += 1
      peak = Math.max(peak, running)
      await tick()
      order.push(n)
      running -= 1
      return n
    }

    const results = await Promise.all([1, 2, 3, 4, 5].map((n) => semaphore.run(task(n))))

    expect(results).toEqual([1, 2, 3, 4, 5])
    expect(peak).toBe(2)
    expect(order).toEqual([1, 2, 3, 4, 5])
  })

  it('rejects when the queue is full and frees the slot when a task fails', async () => {
    const semaphore = createSemaphore({ concurrency: 1, queueLimit: 1 })
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const first = semaphore.run(async () => {
      await gate
      throw new Error('boom')
    })
    const second = semaphore.run(() => Promise.resolve('ok'))

    await expect(semaphore.run(() => Promise.resolve('x'))).rejects.toBeInstanceOf(
      SemaphoreFullError,
    )
    release()
    await expect(first).rejects.toThrow('boom')
    await expect(second).resolves.toBe('ok')
    await expect(semaphore.run(() => Promise.resolve('again'))).resolves.toBe('again')
  })
})
