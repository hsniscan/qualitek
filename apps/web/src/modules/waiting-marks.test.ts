import { describe, expect, it } from 'vitest'
import type { Proposal } from '../api/proposals-schema.ts'
import { waits } from '../proposals/test-proposals.ts'
import { createWaitingMarks, type MarkedStore, type WaitingMarks } from './waiting-marks.ts'

// What waits for a yes in the rows on screen (decision 0034 §7): one question for a page, and none where nothing waits.

const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve()
}
interface World {
  readonly marks: WaitingMarks
  readonly store: MarkedStore
  readonly asked: (readonly string[])[]
  readonly told: {
    readonly ids: readonly string[]
    readonly found: number
    readonly turn: number
  }[]
  /** Answers the question that has waited longest. */
  readonly answer: (found?: readonly Proposal[] | null) => Promise<void>
  readonly here: { hasWaiting: boolean }
}
function world(): World {
  const asked: (readonly string[])[] = []
  const told: World['told'] = []
  const ends: ((found: readonly Proposal[] | null) => void)[] = []
  const here = { hasWaiting: false }
  let turn = 0
  const store: MarkedStore = {
    turn: () => (turn += 1),
    seen: () => here,
    sawWaiting: (ids, found, at) => {
      told.push({ ids, found: found.length, turn: at })
    },
  }
  const marks = createWaitingMarks((ids) => {
    asked.push(ids)
    return new Promise((resolve) => ends.push(resolve))
  })
  return {
    ...{ marks, store, asked, told, here },
    answer: async (found = []) => {
      ends.shift()?.(found)
      await settle()
    },
  }
}

describe('what waits in the rows of a page', () => {
  it('is asked once for a page, when it is known that something waits and who keeps it', async () => {
    const { marks, store, asked, told, answer } = world()
    marks.saw(['a', 'b'])
    marks.know({ store: null, isAny: true })
    marks.know({ store, isAny: null })
    await settle()
    expect(asked).toEqual([])
    marks.know({ store, isAny: true })
    expect(asked).toEqual([['a', 'b']])
    marks.know({ store, isAny: true })
    marks.saw(['c'])
    // One at a time.
    expect(asked).toHaveLength(1)
    await answer([waits('one', 'a')])
    expect(told).toEqual([{ ids: ['a', 'b'], found: 1, turn: 1 }])
    expect(asked).toEqual([['a', 'b'], ['c']])
  })

  it('is not asked where nothing waits', async () => {
    const { marks, store, asked, told } = world()
    marks.know({ store, isAny: false })
    marks.saw(['a'])
    await settle()
    expect([asked, told]).toEqual([[], []])
    // Nor later: those rows were read when nothing waited.
    marks.know({ store, isAny: true })
    expect(asked).toEqual([])
  })

  it('is asked all the same as long as a mark is on screen that may be gone by now', async () => {
    const { marks, store, asked, here } = world()
    here.hasWaiting = true
    marks.know({ store, isAny: false })
    marks.saw(['a'])
    await settle()
    expect(asked).toEqual([['a']])
  })

  it('of a card whose row was not read is asked by itself, once until something is decided', async () => {
    const { marks, store, asked, answer } = world()
    marks.know({ store, isAny: true })
    marks.saw(['a'])
    marks.want('a')
    await answer()
    marks.want('far')
    await answer()
    marks.want('far')
    expect(asked).toEqual([['a'], ['far']])
    marks.decided()
    marks.want('far')
    expect(asked).toHaveLength(3)
  })

  it('that could not be read says nothing, and the next page is asked for', async () => {
    const { marks, store, asked, told, answer } = world()
    marks.know({ store, isAny: true })
    marks.saw(['a'])
    marks.saw(['b'])
    await answer(null)
    expect(told).toEqual([])
    expect(asked).toEqual([['a'], ['b']])
  })

  it('is told no more once the table is gone', async () => {
    const { marks, store, asked, told, answer } = world()
    marks.know({ store, isAny: true })
    marks.saw(['a'])
    marks.stop()
    await answer([waits('one', 'a')])
    marks.saw(['b'])
    expect([asked.length, told]).toEqual([1, []])
  })
})
