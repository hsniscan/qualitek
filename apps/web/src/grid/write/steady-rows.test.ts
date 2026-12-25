import { describe, expect, it } from 'vitest'
import { endsBefore, goesOnAfter, inPlace } from './steady-rows.ts'

const rows = (...ids: readonly string[]): readonly { readonly id: string }[] =>
  ids.map((id) => ({ id }))
const idsOf = (some: ReturnType<typeof rows> | null): readonly string[] | null =>
  some?.map(({ id }) => id) ?? null

describe('a list with a filter that is being written in', () => {
  // On screen are a, b and c; b was written and may stand anywhere, or nowhere.
  const [beside, known] = [new Set(['a', 'c']), new Set(['a', 'b', 'c'])]

  it('goes on after a row that stands beside it in the answer, and not without one', () => {
    const after = (isTop: boolean, ...ids: readonly string[]): readonly string[] | null =>
      idsOf(goesOnAfter(rows(...ids), beside, known, isTop)?.rows ?? null)
    expect(after(false, 'c', 'd', 'e')).toEqual(['d', 'e'])
    expect(after(false, 'z', 'a', 'b', 'c', 'd')).toEqual(['d'])
    // Something may be missing before d; from the first row of the list on nothing can be.
    expect(after(false, 'd', 'e')).toBeNull()
    expect(after(true, 'd', 'e')).toEqual(['d', 'e'])
    // Sorted by what was written into it b has moved away: it says nothing of what stands beside it.
    expect(after(false, 'b', 'f')).toBeNull()
  })

  it('goes on after the last of them: a row others have put in between is none of those', () => {
    const far = ['m', 'n', 'o', 'p', 'q']
    const after = (isTop: boolean, ...ids: readonly string[]): unknown => {
      const found = goesOnAfter(rows(...ids), beside, known, isTop)
      return found === null ? null : [idsOf(found.rows)?.join(''), found.isMoved]
    }
    expect(after(false, 'a', 'x', 'b', 'c', 'd')).toEqual(['d', true])
    expect(after(true, 'x', 'a', 'b', 'c', 'd')).toEqual(['d', true])
    // What stands before the first of them may be of a page that was never read.
    expect(after(false, 'x', 'a', 'b', 'c', 'd')).toEqual(['d', false])
    expect(after(false, 'a', 'c', 'd')).toEqual(['d', false])
    // One that others have taken far away does not take the rows before it along.
    expect(after(false, 'a', ...far, 'c', 'd')).toEqual(['mnopqd', false])
  })

  it('has before it the rows right before one that stands beside it, all of them', () => {
    const before = (size: number, ...ids: readonly string[]): readonly string[] | null =>
      idsOf(endsBefore(rows(...ids), beside, known, size))
    expect(before(2, 'x', 'y', 'z', 'a')).toEqual(['y', 'z'])
    expect(before(2, 'y', 'z', 'b', 'c')).toEqual(['y', 'z'])
    expect(before(2, 'z', 'a')).toBeNull()
    expect(before(1, 'y', 'z')).toBeNull()
  })

  it('rows that are read again keep their places and say that the list has moved', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id, n: 1 })) as [Row, Row, Row]
    interface Row {
      readonly id: string
      readonly n: number
    }
    expect(inPlace([a, b, c], [{ ...b, n: 2 }, a, c])).toEqual({
      ...{ rows: [a, { ...b, n: 2 }, c], isMoved: true },
    })
    expect(inPlace([a, b], [a, { ...b, n: 2 }]).isMoved).toBe(false)
    expect(inPlace([a, b], [a])).toEqual({ rows: [a, b], isMoved: true })
  })
})
