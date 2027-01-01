// A cell of a file that names several (decision 0034 §4a): how it is taken apart, and when a text names more than one.
import { describe, expect, it } from 'vitest'
import { joinedParts, listedParts, maySayMore, namesSeveral, partsOf } from '../../src/index.ts'

describe('the parts of a cell', () => {
  it('stand between the signs of a list, and only then between those of one number', () => {
    expect(listedParts('T-1 / us, T-2 / us;T-3\r\nT-4')).toEqual([
      ...['T-1 / us', 'T-2 / us', 'T-3', 'T-4'],
    ])
    expect(joinedParts('T-1/T-2 + T-3&T-4')).toEqual(['T-1', 'T-2', 'T-3', 'T-4'])
    expect(partsOf('T-1 / T-2, T-3; T-4 + T-5 & T-6\nT-7')).toHaveLength(7)
  })

  it('are as they are seen, and none of them is empty', () => {
    expect(listedParts(' ,T-1\u200b ;\n; T\u00a0 2, ')).toEqual(['T-1', 'T 2'])
    for (const text of ['', ' , ;\n', '\u200b']) expect(listedParts(text)).toEqual([])
  })

  it.each([
    ['T-1, T-2', true],
    ['T-1; ABC', true],
    ['T-1/T-2', true],
    ['A + B', true],
    ['T-1, T-2 / us', true],
    ['T-1', false],
    ['T-1,', false],
    // the number with the company it is of
    ['T-1 / us', false],
    ['', false],
  ])('%j names several: %s', (text, several) => {
    expect(namesSeveral(text)).toBe(several)
  })
})

it.each(['T-1 T-2', 'T-1 | T-2', 'T-1 (T-2)', 'T-1 / T-X', 'T-1, T-2', 'T-1 - T-2'])(
  '%j may say more than one number',
  (text) => {
    expect(maySayMore(text)).toBe(true)
  },
)
it.each(['T-1', ' T-1 ', 'T-1;', 'T-1-T-2', '- T-1'])('%j says one', (text) => {
  expect(maySayMore(text)).toBe(false)
})
