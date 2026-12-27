// Columns come back to where they stood, whichever went first and whichever comes back first (decision 0031, "Komşu ve
// sıra"; K24). By hand: a list from which nothing is ever taken, with a mark on what is away; an added one stands to the
// right of what it was put beside and of all that is away there.
import { describe, expect, it } from 'vitest'
import { neighboursOf, placeIn, wholeList } from '../../src/tables/list-order.ts'
import type { TakenOut } from '../../src/tables/list-order.ts'
import { random } from '../db/random-world.ts'

interface State {
  readonly list: readonly string[]
  readonly taken: readonly TakenOut[]
}
function take({ list, taken }: State, entry: string): State {
  const whole = wholeList(list, taken)
  const row = { entry, ...neighboursOf(whole, whole.indexOf(entry)) }
  return { list: list.filter((one) => one !== entry), taken: [...taken, row] }
}
function bring({ list, taken }: State, entry: string): State {
  const row = taken.find((one) => one.entry === entry)
  if (row === undefined) throw new Error(entry)
  return {
    list: list.toSpliced(placeIn(list, taken, row), 0, entry),
    taken: taken.filter((one) => one !== row),
  }
}

describe('an entry that comes back', () => {
  it('stands beside its left neighbour, and past what is away at the beginning first', () => {
    expect(placeIn(['a', 'b'], [], { before: 'a', after: 'b' })).toBe(1)
    expect(placeIn(['a', 'b'], [], { after: 'a' })).toBe(0)
    const taken = [{ entry: 'x', after: 'y' }]
    expect(placeIn(['a', 'b'], taken, { before: 'x', after: 'b' })).toBe(0)
  })

  it('stands beside its right neighbour when nobody knows the left one, and last when nobody knows either', () => {
    expect(placeIn(['a', 'b'], [], { before: 'gone', after: 'b' })).toBe(1)
    expect(placeIn(['a', 'b'], [], { before: 'gone', after: 'gone' })).toBe(2)
    expect(placeIn(['a', 'b'], [], { before: 'gone' })).toBe(2)
    const taken = [{ entry: 'x', before: 'gone', after: 'b' }]
    expect(placeIn(['a', 'b'], taken, { before: 'x', after: 'x' })).toBe(1)
  })

  it('does not go round for ever when two name each other', () => {
    const taken = [
      { entry: 'x', before: 'y', after: 'y' },
      { entry: 'y', before: 'x', after: 'x' },
    ]
    expect(placeIn(['a'], taken, { before: 'x', after: 'y' })).toBe(1)
    expect(wholeList(['a'], taken)).toHaveLength(3)
  })

  it('at random, with others added meanwhile, 20.000 times', () => {
    const next = random(6)
    const pick = <T>(all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
    let [state, whole] = [{ list: ['a', 'b', 'c'], taken: [] } as State, ['a', 'b', 'c']]
    let [added, brought] = [0, 0]
    for (let step = 0; step < 20_000; step += 1) {
      const isAway = (entry: string): boolean => !state.list.includes(entry)
      if (step % 50 === 0) {
        const size = 1 + Math.floor(next() * 5)
        whole = Array.from({ length: size }, (_, i) => `e${String(step)}_${String(i)}`)
        state = { list: whole, taken: [] }
      }
      const kind = next()
      if (kind < 0.45 && state.list.length > 0) state = take(state, pick(state.list))
      else if (kind < 0.85 && state.taken.length > 0) {
        state = bring(state, pick(state.taken).entry)
        brought += 1
      } else if (state.list.length > 0) {
        const [beside, entry] = [pick(state.list), `n${String(step)}`]
        state = { ...state, list: state.list.toSpliced(state.list.indexOf(beside) + 1, 0, entry) }
        let at = whole.indexOf(beside) + 1
        while (at < whole.length && whole[at] !== entry && isAway(whole[at] ?? '')) at += 1
        whole = whole.toSpliced(at, 0, entry)
        added += 1
      }
      expect(state.list).toEqual(whole.filter((entry) => !isAway(entry)))
      // the database gives the archive back in an order of its own
      expect(wholeList(state.list, state.taken.toReversed())).toEqual(whole)
    }
    expect(Math.min(added, brought)).toBeGreaterThan(2000)
  })
})
