import { describe, expect, it, vi } from 'vitest'
import type { WriteKit } from '../grid/write/kit.ts'
import type { WriteClient } from '../grid/write/write-store.ts'
import type { WriteStores } from '../grid/write/write-stores.ts'
import { OPEN_MS } from '../standing/standing-run.ts'
import { HOLD_MS } from '../ui/hold.ts'
import { createWriteDesk, type WriteDesk } from './write-desk.ts'

// Whose writes the page has, while people come and go (decision 0024, section 4).

interface FakeStores {
  readonly person: string
  readonly did: string[]
  /** They have signed out in another tab. */
  readonly end: () => void
}

interface Desk {
  readonly desk: WriteDesk
  readonly made: FakeStores[]
  loads: number
  isDown: boolean
}

function desk(): Desk {
  const made: FakeStores[] = []
  const writeStoresOf = (_client: unknown, person: string): Partial<WriteStores> => {
    let listener = (): void => undefined
    const did: string[] = []
    made.push({
      ...{ person, did },
      end: () => {
        listener()
      },
    })
    return {
      subscribe: (next) => {
        listener = next
        return () => {
          listener = () => undefined
        }
      },
      signedInAgain: () => did.push('again') as never,
      stop: () => did.push('stop') as never,
      signedOut: () => did.push('signed out') as never,
    }
  }
  const all: Desk = {
    ...{ made, loads: 0, isDown: false },
    desk: createWriteDesk({
      client: {} as never,
      load: () => {
        all.loads += 1
        return all.isDown
          ? Promise.reject(new Error('offline'))
          : Promise.resolve({ writeStoresOf } as unknown as WriteKit)
      },
    }),
  }
  return all
}

describe('the desk', () => {
  it('loads what writing takes only when it is asked for, once', async () => {
    const all = desk()
    all.desk.arrive('one')
    expect([all.loads, all.made.length]).toEqual([0, 0])
    await Promise.all([all.desk.open(), all.desk.open()])
    await all.desk.open()
    expect([all.loads, all.made.length]).toEqual([1, 1])
  })

  it('says when it could not be loaded, and tries again when it is asked to', async () => {
    const all = desk()
    all.desk.arrive('one')
    all.isDown = true
    expect(await all.desk.open()).toBeNull()
    expect(all.desk.seen().hasFailed).toBe(true)
    all.isDown = false
    expect(await all.desk.open()).not.toBeNull()
    expect(all.desk.seen()).toMatchObject({ hasFailed: false })
    expect(all.desk.seen().stores).not.toBeNull()
  })

  it('loads it at once where something is left from before', async () => {
    window.sessionStorage.setItem('qualitek:writes:one:p', 'x')
    const [mine, theirs] = [desk(), desk()]
    mine.desk.arrive('one')
    theirs.desk.arrive('two')
    window.sessionStorage.clear()
    await Promise.resolve()
    expect([mine.loads, theirs.loads]).toEqual([1, 0])
  })

  it('a session that ends keeps them for the same person; for another one they are stopped', async () => {
    const all = desk()
    await all.desk.open()
    all.desk.arrive('one')
    const { stores } = all.desk.seen()
    all.desk.arrive(null)
    all.desk.arrive('one')
    expect(all.desk.seen().stores).toBe(stores)
    expect(all.made[0]?.did).toEqual(['again'])
    all.desk.arrive('two')
    expect(all.made.map(({ person, did }) => [person, did])).toEqual([
      ['one', ['again', 'stop']],
      ['two', []],
    ])
  })

  it('after a sign-out in another tab makes new ones only when the server says who is there', async () => {
    const all = desk()
    await all.desk.open()
    all.desk.arrive('one')
    let asked = 0
    all.desk.onOver(() => {
      asked += 1
    })
    all.made[0]?.end()
    expect([asked, all.desk.seen().isOver, all.desk.seen().stores]).toEqual([1, true, null])
    // Nobody could say, then somebody else: nothing is made for the first one.
    all.desk.goOn(null)
    all.desk.goOn('two')
    expect([all.made.length, all.desk.seen().isOver]).toEqual([1, true])
    all.desk.goOn(null)
    expect(all.desk.seen().isUnknown).toBe(true)
    all.desk.askAgain()
    expect([asked, all.desk.seen().isUnknown]).toEqual([2, false])
    all.desk.goOn('one')
    expect([all.made.length, all.desk.seen().isOver]).toEqual([2, false])
  })

  it('signed out here is not asked about: it is known', async () => {
    const all = desk()
    await all.desk.open()
    all.desk.arrive('one')
    let asked = 0
    all.desk.onOver(() => {
      asked += 1
    })
    all.desk.signedOut()
    all.made[0]?.end()
    expect([all.made[0]?.did, asked, all.desk.seen().isOver]).toEqual([['signed out'], 0, false])
    all.desk.arrive('one')
    expect(all.made).toHaveLength(2)
  })

  it.each<[string, (desk: WriteDesk) => void]>([
    [
      'signs out',
      (one) => {
        one.signedOut()
      },
    ],
    [
      'is another one',
      (one) => {
        one.arrive('two')
      },
    ],
    [
      'closes the page',
      (one) => {
        one.stop()
      },
    ],
  ])('whoever %s sends no rules to the records any more', async (_how, leave) => {
    vi.useFakeTimers()
    let applied = 0
    const busy = { code: 'service_busy', fields: [], retryAfterSeconds: null }
    const all = createWriteDesk({
      client: {
        countFills: () =>
          Promise.resolve({
            ok: true,
            data: { types: [{ type: 'lift', changes: 3, kept: 0, used: [] }], seen: 's' },
          }),
        applyFills: () => {
          applied += 1
          return Promise.resolve({ ok: false, error: busy })
        },
      } as never,
      load: () => Promise.reject(new Error('not asked for')),
    })
    all.arrive('one')
    const run = all.standing.of('p', 'lift_rule', 'one')
    run.enter(() => undefined)
    await vi.advanceTimersByTimeAsync(OPEN_MS + HOLD_MS)
    run.apply()
    await vi.advanceTimersByTimeAsync(0)
    expect(applied).toBe(1)
    leave(all)
    await vi.advanceTimersByTimeAsync(200_000)
    vi.useRealTimers()
    expect(applied).toBe(1)
    expect(all.standing.of('p', 'lift_rule', 'one')).not.toBe(run)
  })

  it('what the queue looks up waits for its turn: with the box of options it is one question', async () => {
    const asked: string[] = []
    let queued: WriteClient | null = null
    const all = createWriteDesk({
      client: {
        resolve: () => {
          asked.push('names')
          return Promise.resolve({ ok: true, data: { resolved: [], stamp: '' } })
        },
      } as never,
      load: () =>
        Promise.resolve({
          writeStoresOf: (client: WriteClient) => {
            queued = client
            return { subscribe: () => () => undefined }
          },
        } as unknown as WriteKit),
    })
    await all.open()
    all.arrive('one')
    let answer = (): void => undefined
    const turn = { isWanted: () => true }
    const box = all.asking.run(
      () =>
        new Promise<string>((resolve) => {
          asked.push('box')
          answer = () => {
            resolve('list')
          }
        }),
      turn,
    )
    const names = (queued as WriteClient | null)?.resolve('p', 't', { field: 'f', resolve: [] })
    await Promise.resolve()
    expect(asked).toEqual(['box'])
    answer()
    expect(await box).toBe('list')
    expect(await names).toMatchObject({ ok: true })
    expect(asked).toEqual(['box', 'names'])
  })
})
