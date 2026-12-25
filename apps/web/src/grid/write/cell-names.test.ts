import { describe, expect, it } from 'vitest'
import { rowGrounds, typedName } from './cell-names.ts'
import type { DrawnCell } from './writes-seen.ts'

const PART = { field: 'part', link: true, within: ['drawing'] } as const
const row = { id: 'r1', values: { drawing: { items: [{ link: 'l', id: 'd1' }] } } }
const beside = (typed?: Partial<DrawnCell>): ReturnType<typeof rowGrounds> =>
  rowGrounds(PART, row, {
    cellAt: () => typed as DrawnCell | undefined,
    isUndoing: () => false,
  })

describe('beside which record the list of a cell is asked for', () => {
  it('what stands in the row, or what is on its way there', () => {
    expect(beside()).toEqual({ drawing: 'd1' })
    expect(beside({ state: 'saving', value: 'd2' })).toEqual({ drawing: 'd2' })
    expect(beside({ state: 'waiting', value: null })).toEqual({})
  })

  it.each(['refused', 'asked'] as const)(
    '%s: it is not known which one it will be, and no list is asked for',
    (state) => {
      expect(beside({ state, value: 'd2' })).toBe('waits')
    },
  )

  it('nor while what stands there is being undone', () => {
    const seen = { cellAt: () => undefined, isUndoing: () => true }
    expect(rowGrounds(PART, row, seen)).toBe('waits')
  })

  it('nor while only its number is typed', () => {
    expect(beside({ state: 'saving', text: 'DR-2' })).toBe('waits')
  })
})

describe('what is written in a cell that waits', () => {
  it.each([
    [{ text: ' K-014 ' }, 'K-014'],
    [{ text: 'K-01', shown: 'K-015', isChosen: true, value: 'm15' }, 'K-015'],
    // K-01 may be somebody else.
    [{ text: 'K-01', isChosen: true, value: 'm15' }, 'chosen'],
    [{ text: '', value: 'm15' }, 'chosen'],
    [{ text: '', value: null }, ''],
  ] as const)('%o: %s', (cell, name) => {
    expect(typedName(cell, 'chosen')).toBe(name)
  })
})
