import { describe, expect, it } from 'vitest'
import type { GridRow } from './types.ts'
import { standsOn, type ActiveCell } from './use-active-cell.ts'

const row = (id: string, version = 1): GridRow => ({ id, version, key: id, closed: [], values: {} })
const on = (record: GridRow | undefined): ActiveCell => ({
  ...{ row: 7, column: 1, record, move: 1, first: false, edit: null, path: 'note' },
})

describe('the place of a record that is in no page any more', () => {
  it('is where they stand, if it is the one they stand on, also as it was read before', () => {
    expect(standsOn(on(row('a')), row('a', 2))).toBe(7)
  })
  it.each([
    ['another one', on(row('b'))],
    ['a row that is still on its way', on(undefined)],
    ['none', null],
  ])('is not known where they stand on %s', (_name, active) => {
    expect(standsOn(active, row('a'))).toBeNull()
  })
})
