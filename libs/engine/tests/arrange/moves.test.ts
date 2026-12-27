// What is said to be moved (decision 0031, 6b-6): as few as it can be.
import { describe, expect, it } from 'vitest'
import { fewestMoved } from '../../src/arrange/index.ts'
import { randomFrom } from '../records/random.ts'
import { shuffled } from './support.ts'

const ALL = ['a', 'b', 'c', 'd', 'e', 'f']

describe('the columns that were moved', () => {
  it.each([
    ['nothing', 'abcdef', ''],
    ['the last one put first', 'fabcde', 'f'],
    ['the first one put last', 'bcdefa', 'a'],
    // it is the one that has something to its left now
    ['two neighbours', 'bacdef', 'a'],
    ['one from the middle, and another', 'acefdb', 'db'],
  ])('%s', (_name, after, moved) => {
    expect(fewestMoved(ALL, Array.from(after))).toEqual(Array.from(moved))
  })

  it('are never more than the fewest that explain the order, by hand', () => {
    const next = randomFrom(17)
    for (let round = 0; round < 500; round += 1) {
      const after = shuffled(next, ALL)
      const moved = fewestMoved(ALL, after)
      const staysIn = (gone: readonly string[]): boolean => {
        const left = after.filter((one) => !gone.includes(one))
        return left.join('') === left.toSorted().join('')
      }
      // every set of the six, as the bits of a number
      const sets = Array.from({ length: 64 }, (_, bits) => ALL.filter((_one, i) => bits & (1 << i)))
      const fewest = Math.min(...sets.filter(staysIn).map(({ length }) => length))
      expect(staysIn(moved), after.join('')).toBe(true)
      expect(moved.length, after.join('')).toBe(fewest)
    }
  })
})
