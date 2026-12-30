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

/** Of somebody else every time, unless it is said whose it is. */
let people = 0
function start(slots: ChangeSlots, key: string, person?: string): Change {
  let runs = false
  let end: () => void = () => undefined
  const ended = new Promise<void>((resolve) => {
    end = resolve
  })
  people += 1
  const of = { key, person: person ?? `person ${String(people)}` }
  const result = slots.run(of, async () => {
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

/** A change that is over at once. */
const quick = (slots: ChangeSlots, key: string, person: string): Promise<string> =>
  slots.run({ key, person }, () => Promise.resolve('in'))
const isRefused = (change: Promise<unknown>): Promise<void> =>
  expect(change).rejects.toBeInstanceOf(ChangesBusyError)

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

  it('one change at a time for a person, whatever it is about; others are not held up by it', async () => {
    const slots = createChangeSlots()
    const [mine, mineToo, other] = [
      start(slots, 'a', 'me'),
      start(slots, 'b', 'me'),
      start(slots, 'b', 'you'),
    ]
    await settled()
    expect(which([mine, mineToo, other])).toEqual([true, false, true])
    other.end()
    await other.result
    await settled()
    expect(mineToo.runs()).toBe(false)
    mine.end()
    await mine.result
    await settled()
    expect(mineToo.runs()).toBe(true)
    mineToo.end()
    await mineToo.result
  })

  it('a queue of its own for every person, all keys together: a full one refuses that person only', async () => {
    const slots = createChangeSlots()
    const keys = ['a', 'b', 'c']
    const all = Array.from({ length: 1 + CHANGE_SLOTS.queuePerPerson }, (_, i) =>
      start(slots, keys[i % 3] ?? 'a', 'me'),
    )
    for (const key of [...keys, 'd']) await isRefused(quick(slots, key, 'me'))
    // Somebody else, about the very same: waits for the one change that is under way, is not refused,
    // and comes before the twenty that were there first.
    const other = start(slots, 'a', 'you')
    all[0]?.end()
    await all[0]?.result
    await settled()
    expect(other.runs()).toBe(true)
    for (const change of [...all, other]) change.end()
    expect(await Promise.all(all.map((change) => change.result))).toHaveLength(all.length)
    // Nobody is left in the queue.
    await expect(quick(slots, 'a', 'me')).resolves.toBe('in')
  })

  it('a full queue of one person takes no place from another who has to wait too', async () => {
    const slots = createChangeSlots({ slots: 1, queuePerPerson: 1 })
    const all = [start(slots, 'a', 'me'), start(slots, 'a', 'me'), start(slots, 'b', 'you')]
    await isRefused(quick(slots, 'c', 'me'))
    await isRefused(quick(slots, 'c', 'you'))
    for (const change of all) change.end()
    expect(await Promise.all(all.map((change) => change.result))).toEqual(['a', 'a', 'b'])
  })

  it('people take turns: whoever keeps coming goes behind everybody who was let in before them', async () => {
    const slots = createChangeSlots()
    const order: string[] = []
    const change = (person: string): Promise<void> =>
      slots.run({ key: 'a', person }, async () => {
        order.push(person)
        await Promise.resolve()
      })
    // Five of one person are there first; of each of the others two.
    const all = ['me', 'me', 'me', 'me', 'me', 'you', 'you', 'her', 'her'].map(change)
    await Promise.all(all)
    expect(order).toEqual(['me', 'you', 'her', 'me', 'you', 'her', 'me', 'me', 'me'])
  })

  it('two people who come again and again with one change each: the three of a third all get in', async () => {
    const slots = createChangeSlots()
    const order: string[] = []
    const change = (person: string): Promise<void> =>
      slots.run({ key: 'a', person }, () => {
        order.push(person)
        return Promise.resolve()
      })
    let on = true
    const again = async (person: string): Promise<void> => {
      // Enough for them to be passed over for ever; then the test fails instead of never ending.
      while (on && order.length < 200) await change(person)
    }
    const others = [again('you'), again('her')]
    await Promise.all(['me', 'me', 'me'].map(change))
    on = false
    await Promise.all(others)
    // Each of the three was passed by each of the two at most once.
    const mine = order.flatMap((person, i) => (person === 'me' ? [i] : []))
    expect(mine).toHaveLength(3)
    expect(mine.map((at, i) => at - (mine[i - 1] ?? -1) - 1).filter((n) => n > 2)).toEqual([])
  })

  it('a person of whom nothing is left here is new when they come again: behind who was there', async () => {
    const slots = createChangeSlots({ slots: 1 })
    await quick(slots, 'a', 'me')
    const [first, other, mine] = [start(slots, 'x'), start(slots, 'a'), start(slots, 'a', 'me')]
    first.end()
    await first.result
    await settled()
    expect(which([other, mine])).toEqual([true, false])
    for (const change of [other, mine]) change.end()
    await Promise.all([other.result, mine.result])
  })

  it('the same when their last change was not made but given up', async () => {
    const slots = createChangeSlots({ slots: 1 })
    const [mine, late] = [start(slots, 'a', 'me'), start(slots, 'a', 'me')]
    const refused = isRefused(late.result)
    const long = start(slots, 'x')
    mine.end()
    await mine.result
    await vi.advanceTimersByTimeAsync(CHANGE_SLOTS.waitMs)
    await refused
    expect([long.runs(), late.runs()]).toEqual([true, false])
    const [other, again] = [start(slots, 'a'), start(slots, 'a', 'me')]
    long.end()
    await long.result
    await settled()
    expect(which([other, again])).toEqual([true, false])
    for (const change of [other, again]) change.end()
    await Promise.all([other.result, again.result])
  })

  it('a wait has an end, and nothing ran; the place in the queue is free again', async () => {
    const slots = createChangeSlots({ queuePerPerson: 1 })
    const [first, second] = [start(slots, 'a', 'me'), start(slots, 'a', 'me')]
    const refused = isRefused(second.result)
    await vi.advanceTimersByTimeAsync(CHANGE_SLOTS.waitMs - 1)
    expect(second.runs()).toBe(false)
    await isRefused(quick(slots, 'a', 'me'))
    await vi.advanceTimersByTimeAsync(1)
    await refused
    const fourth = start(slots, 'a', 'me')
    first.end()
    fourth.end()
    expect(await fourth.result).toBe('a')
    expect(second.runs()).toBe(false)
  })

  it('a change that fails gives its slot back', async () => {
    const slots = createChangeSlots({ slots: 1 })
    const of = { key: 'a', person: 'me' }
    await expect(slots.run(of, () => Promise.reject(new Error('boom')))).rejects.toThrow('boom')
    await expect(quick(slots, 'a', 'me')).resolves.toBe('in')
  })

  it('a change cannot ask for a second slot, of any key; afterwards it can', async () => {
    const slots = createChangeSlots()
    const inside = (key: string): Promise<unknown> =>
      slots.run({ key: 'a', person: 'me' }, () => quick(slots, key, 'you'))
    await expect(inside('a')).rejects.toBeInstanceOf(NestedSlotError)
    await expect(inside('b')).rejects.toBeInstanceOf(NestedSlotError)
    await expect(quick(slots, 'b', 'you')).resolves.toBe('in')
  })

  it('a queue in front of the slots: inside it one slot after the other, never the other way round', async () => {
    const [queue, slots] = [createChangeSlots({ slots: 1, outer: true }), createChangeSlots()]
    const me = { key: 'a', person: 'me' }
    const both = queue.run(me, async () => [
      await quick(slots, 'a', 'me'),
      await quick(slots, 'a', 'me'),
    ])
    await expect(both).resolves.toEqual(['in', 'in'])
    const nested = [
      queue.run(me, () => quick(queue, 'b', 'you')),
      slots.run(me, () => quick(queue, 'b', 'you')),
      queue.run(me, () => slots.run(me, () => quick(slots, 'b', 'you'))),
    ]
    for (const one of nested) await expect(one).rejects.toBeInstanceOf(NestedSlotError)
  })

  it('has the limits that were decided', () => {
    expect(CHANGE_SLOTS).toEqual({ slots: 3, queuePerPerson: 20, waitMs: 5000 })
  })
})
