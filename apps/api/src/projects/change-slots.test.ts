import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CHANGE_SLOTS,
  ChangesBusyError,
  createChangeSlots,
  NestedSlotError,
  type ChangeSlots,
} from './change-slots.ts'

/** A change that is under way until it is told to end. */
interface Change {
  readonly result: Promise<string>
  readonly runs: () => boolean
  readonly end: () => void
}

function start(slots: ChangeSlots, key: string): Change {
  let runs = false
  let end: () => void = () => undefined
  const ended = new Promise<void>((resolve) => {
    end = resolve
  })
  const result = slots.run(key, async () => {
    runs = true
    await ended
    return key
  })
  return {
    result,
    runs: () => runs,
    end: () => {
      end()
    },
  }
}

const settled = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0)
const which = (changes: readonly Change[]): readonly boolean[] => changes.map((c) => c.runs())

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('createChangeSlots', () => {
  it('three changes at once, one for a key; whoever cannot go in is passed over', async () => {
    const slots = createChangeSlots()
    const [a1, a2, b, a3, c, d] = ['a', 'a', 'b', 'a', 'c', 'd'].map((key) => start(slots, key))
    if (!a1 || !a2 || !b || !a3 || !c || !d) throw new Error('no change')
    const all = [a1, a2, b, a3, c, d]
    await settled()
    // The second change of a waits for the first, and b and c do not wait for either.
    expect(which(all)).toEqual([true, false, true, false, true, false])
    b.end()
    await b.result
    await settled()
    // The slot is free and a is still busy: d comes before a2, which was there first.
    expect(which(all)).toEqual([true, false, true, false, true, true])
    a1.end()
    await a1.result
    await settled()
    expect(which(all)).toEqual([true, true, true, false, true, true])
    a2.end()
    await a2.result
    await settled()
    expect(which(all)).toEqual([true, true, true, true, true, true])
    for (const change of all) change.end()
    expect(await Promise.all(all.map((change) => change.result))).toEqual([
      ...['a', 'a', 'b', 'a', 'c', 'd'],
    ])
  })

  it('a queue of its own for every key: a full one refuses at once and holds up nobody else', async () => {
    const slots = createChangeSlots()
    const all = Array.from({ length: 1 + CHANGE_SLOTS.queuePerKey }, () => start(slots, 'a'))
    await expect(slots.run('a', () => Promise.resolve('x'))).rejects.toBeInstanceOf(
      ChangesBusyError,
    )
    await expect(slots.run('b', () => Promise.resolve('in'))).resolves.toBe('in')
    for (const change of all) change.end()
    expect(await Promise.all(all.map((change) => change.result))).toHaveLength(all.length)
    // Nobody is left in the queue.
    await expect(slots.run('a', () => Promise.resolve('in'))).resolves.toBe('in')
  })

  it('a full queue of one key takes no place from another that has to wait too', async () => {
    const slots = createChangeSlots({ slots: 1, queuePerKey: 1 })
    const [a1, a2, b] = [start(slots, 'a'), start(slots, 'a'), start(slots, 'b')]
    await expect(slots.run('a', () => Promise.resolve('x'))).rejects.toBeInstanceOf(
      ChangesBusyError,
    )
    await expect(slots.run('b', () => Promise.resolve('x'))).rejects.toBeInstanceOf(
      ChangesBusyError,
    )
    for (const change of [a1, a2, b]) change.end()
    expect(await Promise.all([a1.result, a2.result, b.result])).toEqual(['a', 'a', 'b'])
  })

  it('a wait has an end, and nothing ran; the place in the queue is free again', async () => {
    const slots = createChangeSlots({ queuePerKey: 1 })
    const first = start(slots, 'a')
    const second = start(slots, 'a')
    const refused = expect(second.result).rejects.toBeInstanceOf(ChangesBusyError)
    await vi.advanceTimersByTimeAsync(CHANGE_SLOTS.waitMs - 1)
    expect(second.runs()).toBe(false)
    const third = slots.run('a', () => Promise.resolve('x'))
    await expect(third).rejects.toBeInstanceOf(ChangesBusyError)
    await vi.advanceTimersByTimeAsync(1)
    await refused
    const fourth = start(slots, 'a')
    first.end()
    fourth.end()
    expect(await fourth.result).toBe('a')
    expect(second.runs()).toBe(false)
  })

  it('a change that fails gives its slot back', async () => {
    const slots = createChangeSlots({ slots: 1 })
    await expect(slots.run('a', () => Promise.reject(new Error('boom')))).rejects.toThrow('boom')
    await expect(slots.run('a', () => Promise.resolve('in'))).resolves.toBe('in')
  })

  it('a change cannot ask for a second slot, of any key; afterwards it can', async () => {
    const slots = createChangeSlots()
    const inside = (key: string): Promise<unknown> =>
      slots.run('a', () => slots.run(key, () => Promise.resolve('never')))
    await expect(inside('a')).rejects.toBeInstanceOf(NestedSlotError)
    await expect(inside('b')).rejects.toBeInstanceOf(NestedSlotError)
    await expect(slots.run('b', () => Promise.resolve('in'))).resolves.toBe('in')
  })
})
