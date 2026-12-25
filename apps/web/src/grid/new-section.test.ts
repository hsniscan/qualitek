import { describe, expect, it } from 'vitest'
import { tree } from '../test/grid-fixtures.ts'
import { rowAt, rowsInSight, rowTop, scrollTo, layoutOf, windowOf, HEAD_HEIGHT } from './layout.ts'
import { withNewRows } from './new-section.ts'
import type { ListSeen } from './row-store.ts'
import type { GridRow } from './types.ts'

const inList = (total: number): ListSeen => ({
  ...{ list: 1, total, counted: total, stale: false, failed: false, old: false, readAt: 1 },
  ...{ isMoved: false, since: 0, anchorOf: () => null, isAnchored: () => false },
  isOneWith: () => true,
  rowAt: (row) => (row < total ? tree(row) : undefined),
  placeOf: (id) => {
    const n = Number(id.slice('tree-'.length))
    return n < total ? n : null
  },
})
const fresh = (n: number): GridRow => ({ ...tree(n), isNew: 'saved' })

describe('rows under a list', () => {
  it('stand behind its last one, and are found by their own names', () => {
    const seen = withNewRows(inList(10), [fresh(3), fresh(70)])
    expect(seen).toMatchObject({ total: 12, listed: 10, inList: { total: 10 } })
    expect([seen.rowAt(3), seen.rowAt(10), seen.rowAt(11), seen.rowAt(12)]).toEqual([
      ...[tree(3), fresh(3), fresh(70), undefined],
    ])
    // The same record twice: the row of the list and the one under it.
    expect([seen.placeOf('tree-3'), seen.placeOf('new tree-3')]).toEqual([3, 10])
    // One that is only under it is found by its record as well.
    expect([seen.placeOf('tree-70'), seen.placeOf('tree-71')]).toEqual([11, null])
  })

  it('can be reached under a list that is longer than a page can be', () => {
    const seen = withNewRows(inList(900_000), [fresh(1)])
    expect(rowTop(seen.total, 52, seen.listed)).toBeLessThan(15_000_000)
    expect(seen.rowAt(seen.listed)).toEqual(fresh(1))
    expect(seen.placeOf('tree-800000')).toBeNull()
    expect(withNewRows(inList(900_000), []).total).toBe(900_000)
  })
})

describe('the line over them', () => {
  const HEIGHT = 40
  const view = { top: 0, left: 0, width: 500, height: HEAD_HEIGHT + 200 }
  it('moves them down by one row, and nothing else', () => {
    expect([9, 10, 11].map((row) => rowTop(row, HEIGHT, 10))).toEqual([360, 440, 480])
    expect([399, 400, 439, 440, 480].map((pixels) => rowAt(pixels, HEIGHT, 10))).toEqual([
      ...[9, 10, 10, 10, 11],
    ])
  })

  it('is in sight with the rows on both sides of it', () => {
    // Five lines: two rows, the one between, two rows.
    expect(rowsInSight({ ...view, top: 8 * HEIGHT }, HEIGHT, 14, 10)).toEqual([8, 12])
    // Its line alone at the lower edge: no row of them is seen yet.
    expect(rowsInSight({ ...view, top: 6 * HEIGHT }, HEIGHT, 14, 10)).toEqual([6, 10])
    const layout = layoutOf([], new Set(), 500)
    expect(windowOf(layout, { ...view, top: 8 * HEIGHT }, HEIGHT, 14, 10).endRow).toBe(14)
    expect(scrollTo(layout, view, HEIGHT, { row: 13, column: 0 }, false, 10).top).toBe(
      15 * HEIGHT - 200,
    )
  })
})
