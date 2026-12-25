// Rows that are written with several statements: none of them is lost and none comes twice.
import { describe, expect, it } from 'vitest'
import { inPieces } from '../../src/records/write/unnest.ts'

describe('rows in pieces', () => {
  it.each([
    [0, []],
    [1, [1]],
    [2, [2]],
    [3, [2, 1]],
    [4, [2, 2]],
    [5, [2, 2, 1]],
  ])('of two: %i rows are %j', (count, sizes) => {
    const rows = Array.from({ length: count }, (_v, i) => i)
    const pieces = inPieces(rows, 2)
    expect(pieces.map(({ length }) => length)).toEqual(sizes)
    expect(pieces.flat()).toEqual(rows)
  })
})
