import { describe, expect, it } from 'vitest'
import { both, column, TREE_COLUMNS } from '../test/grid-fixtures.ts'
import {
  columnsInSight,
  columnUnder,
  columnWidth,
  drawableRows,
  fitsBand,
  HEAD_HEIGHT,
  foldedGroups,
  layoutOf,
  rowsInSight,
  scrollTo,
  windowOf,
  type GridLayout,
  type Viewport,
} from './layout.ts'

const NONE: ReadonlySet<string> = new Set()
const WIDE = 1200
const wide = layoutOf(TREE_COLUMNS, NONE, WIDE)
const names = ({ columns }: GridLayout): readonly string[] => columns.map(({ id }) => id)
const view = (overrides: Partial<Viewport> = {}): Viewport => ({
  top: 0,
  left: 0,
  width: WIDE,
  height: 872,
  ...overrides,
})

it('the column under a point is found by its place, also where the table is scrolled aside', () => {
  const middle = ({ left, width }: { left: number; width: number }): number => left + width / 2
  const at = (column: number, scrolled = 0): number => {
    const one = wide.columns[column]
    if (one === undefined) throw new Error('no such column')
    const x = one.frozen ? middle(one) : wide.frozenWidth + middle(one) - scrolled
    return columnUnder(wide, x, scrolled)
  }
  expect([at(0), at(2), at(3), at(6)]).toEqual([0, 2, 3, 6])
  // The frozen ones stay where they are.
  const scrolled = wide.columns[5]?.left ?? 0
  expect([at(1, scrolled), at(5, scrolled), at(8, scrolled)]).toEqual([1, 5, 8])
})

describe('the columns', () => {
  it('stand one beside the other, the frozen ones in their own part', () => {
    expect(wide.frozenCount).toBe(3)
    for (const part of [wide.columns.slice(0, 3), wide.columns.slice(3)]) {
      let left = 0
      for (const one of part) {
        expect(one.left, one.id).toBe(left)
        left += one.width
      }
    }
    const last = wide.columns.at(-1)
    expect(wide.scrollWidth).toBe((last?.left ?? 0) + (last?.width ?? 0))
    expect(wide.frozenWidth).toBe(wide.columns[2] && wide.columns[2].left + wide.columns[2].width)
  })

  it('come first when they are frozen, wherever the view has them', () => {
    const late = [column('a', 'A'), column('b', 'B', 'text', { frozen: true })]
    expect(names(layoutOf(late, NONE, WIDE))).toEqual(['b', 'a'])
  })

  it('are as wide as their kind and their heading need, within limits', () => {
    expect(columnWidth(column('n', 'Çap', 'number'))).toBe(72)
    expect(columnWidth(column('d', 'Tarih', 'date'))).toBe(108)
    // A short heading is not broken; of a long one the longer of its two lines counts.
    expect(columnWidth(column('s', 'Boru boyu', 'number'))).toBe(89)
    const long = columnWidth(column('l', 'Et kalınlığı ölçüsü', 'number'))
    expect(long).toBeLessThan(columnWidth(column('l', 'Etkalınlığıölçüsü', 'number')))
    expect(columnWidth(column('x', 'x'.repeat(90)))).toBe(280)
    // The longest language decides: changing it must not move the columns.
    const english = { ...column('e', 'Ad'), label: both('Ad', 'Pneumatic') }
    expect(columnWidth(english)).toBe(columnWidth({ ...english, label: both('Pneumatic', 'Ad') }))
    const plain = column('c', 'Muayenesonucu', 'choice')
    expect(columnWidth({ ...plain, later: 'computed' })).toBe(columnWidth(plain) + 20)
  })
})

describe('groups', () => {
  it('open folded show their main columns, and all of them once opened', () => {
    expect(names(wide)).not.toContain('prune.day')
    expect(names(wide)).toContain('prune.result')
    const opened = names(layoutOf(TREE_COLUMNS, new Set(['care.prune']), WIDE))
    expect(opened).toContain('prune.day')
    expect(opened).not.toContain('water.day')
  })

  it('have one heading, exactly over their neighbouring columns', () => {
    expect(wide.bands.map(({ id }) => id)).toEqual([
      'care.prune',
      'care.water',
      'keepers low',
      'keepers high',
    ])
    for (const { id, left, width } of wide.bands) {
      const inside = wide.columns.filter(({ parts }) => parts[0]?.top?.id === id)
      expect(left, id).toBe(inside[0]?.left)
      expect(width, id).toBe(inside.reduce((sum, one) => sum + one.width, 0))
    }
  })

  it('are headed again after a column that came in between, and never over it', () => {
    const [share, , result] = TREE_COLUMNS.filter(({ top }) => top?.id === 'care.prune')
    if (share === undefined || result === undefined) throw new Error('fixture')
    const mixed = layoutOf([share, column('between', 'Araya giren'), result], NONE, WIDE)
    const [, between] = mixed.columns
    expect(mixed.bands).toHaveLength(2)
    for (const { left, width } of mixed.bands) {
      expect(left + width <= (between?.left ?? 0) || left > (between?.left ?? 0)).toBe(true)
    }
  })

  it('stand between two lines, one where they touch', () => {
    const [prune, water] = wide.bands
    if (prune === undefined || water === undefined) throw new Error('fixture')
    expect(wide.edges.slice(0, 3)).toEqual([prune.left, water.left, water.left + water.width])
    expect(wide.edges).toHaveLength(5)
  })

  it('say whether they can be folded', () => {
    const open = layoutOf(TREE_COLUMNS, new Set(['care.water']), WIDE).bands
    expect(open.map((band) => band.open)).toEqual([false, true, null, null])
  })
})

describe('on a narrow screen', () => {
  it('the frozen columns become one, once they take more than their share', () => {
    const { frozenWidth } = wide
    const limit = Math.ceil(frozenWidth / 0.45)
    expect(layoutOf(TREE_COLUMNS, NONE, limit + 1).merged).toBe(false)
    const narrow = layoutOf(TREE_COLUMNS, NONE, limit - 10)
    expect(narrow.merged).toBe(true)
    expect(narrow.frozenCount).toBe(1)
    expect(narrow.columns[0]?.parts.map(({ path }) => path)).toEqual(['grove', 'line', 'tree_no'])
    expect(narrow.frozenWidth).toBeLessThan(frozenWidth)
    expect(narrow.columns).toHaveLength(wide.columns.length - 2)
  })

  it('beside a card they stay apart as long as another column can be read beside them', () => {
    const beside = (room: number): boolean =>
      layoutOf(TREE_COLUMNS, NONE, room, TREE_COLUMNS, true).merged
    const { frozenWidth } = wide
    expect([beside(frozenWidth + 100), beside(frozenWidth + 99)]).toEqual([false, true])
  })

  it('one frozen column stays as it is, and nothing is merged before the width is known', () => {
    const one = [column('a', 'A', 'long_text', { frozen: true }), column('b', 'B')]
    expect(layoutOf(one, NONE, 300).merged).toBe(false)
    expect(layoutOf(TREE_COLUMNS, NONE, 0).merged).toBe(false)
  })
})

describe('what is in sight', () => {
  it('is worked out from how far the table is scrolled', () => {
    expect(rowsInSight(view(), 40, 1_000)).toEqual([0, 20])
    expect(rowsInSight(view({ top: 4_010 }), 40, 1_000)).toEqual([100, 121])
    expect(rowsInSight(view({ top: 4_010 }), 40, 105)).toEqual([100, 105])
    const [first, end] = columnsInSight(wide, view({ left: 200, width: 700 }))
    const across = 700 - wide.frozenWidth
    wide.columns.slice(3).forEach(({ left, width }, at) => {
      const isSeen = left + width > 200 && left < 200 + across
      expect(at + 3 >= first && at + 3 < end, String(at)).toBe(isSeen)
    })
  })

  it('is drawn with a few rows and columns more on every side', () => {
    for (const left of [0, 37, 333, 900, wide.scrollWidth]) {
      const at = view({ left, top: 4_000, width: 700 })
      const drawn = windowOf(wide, at, 40, 1_000)
      const [first, end] = columnsInSight(wide, at)
      expect(drawn.firstRow).toBe(92)
      expect(drawn.endRow).toBe(128)
      expect(drawn.firstColumn).toBeLessThanOrEqual(first)
      expect(drawn.endColumn).toBeGreaterThanOrEqual(end)
      expect(drawn.firstColumn).toBeGreaterThanOrEqual(wide.frozenCount)
      expect(drawn.endColumn).toBeLessThanOrEqual(wide.columns.length)
    }
  })

  it('is far less than everything, and moves on in steps', () => {
    const many = Array.from({ length: 90 }, (_, i) => column(`c${String(i)}`, 'Sütun'))
    const big = layoutOf(many, NONE, WIDE)
    const at = (left: number): readonly number[] => {
      const { firstColumn, endColumn } = windowOf(big, view({ left }), 40, 100)
      expect(endColumn - firstColumn).toBeLessThan(30)
      return [firstColumn, endColumn]
    }
    const windows = Array.from({ length: 400 }, (_, i) => at(2_000 + i).join())
    expect(new Set(windows).size).toBeLessThan(4)
  })

  it('ends where a browser can no longer draw, by pixels and not by rows', () => {
    expect(drawableRows(100_000, 40)).toBe(100_000)
    expect(drawableRows(1_000_000, 40)).toBe(375_000)
    expect(drawableRows(1_000_000, 56)).toBe(267_857)
  })
})

describe('bringing a cell into sight', () => {
  const small = view({ width: 700, height: HEAD_HEIGHT + 400, top: 1_000, left: 200 })
  const at = (row: number, id: string): { top: number; left: number } =>
    scrollTo(wide, small, 40, { row, column: names(wide).indexOf(id) })

  it('moves as little as it takes', () => {
    expect(at(30, 'planted')).toEqual({ top: 1_000, left: 200 })
    expect(at(10, 'planted').top).toBe(400)
    // Whole rows: the last one is not cut by the edge.
    expect(at(40, 'planted').top).toBe(41 * 40 - 400)
  })

  it('never leaves it under the frozen columns or beyond the edge', () => {
    for (const { id, left, width, frozen } of wide.columns) {
      const to = at(30, id)
      if (frozen) expect(to.left).toBe(200)
      else {
        expect(to.left, id).toBeLessThanOrEqual(left)
        expect(to.left + 700 - wide.frozenWidth, id).toBeGreaterThanOrEqual(left + width)
      }
    }
  })

  it('puts a column somebody asked for beside the frozen ones, unless the table ends before', () => {
    const go = (id: string): number =>
      scrollTo(wide, small, 40, { row: 30, column: names(wide).indexOf(id) }, true).left
    expect(go('planted')).toBe(wide.columns.find(({ id }) => id === 'planted')?.left)
    expect(go('last')).toBe(wide.scrollWidth - (700 - wide.frozenWidth))
  })

  it('goes to the beginning of the row for its first column, and nowhere for another frozen one', () => {
    const go = (first: boolean): number =>
      scrollTo(wide, small, 40, { row: 30, column: 0 }, first).left
    expect(go(true)).toBe(0)
    expect(go(false)).toBe(200)
  })

  it('leaves the rows where they are for a heading', () => {
    expect(at(-1, 'last').top).toBe(1_000)
    expect(at(-1, 'last').left).toBeGreaterThan(200)
  })
})

it('the name of a group needs room for the button beside it as well, where there is one', () => {
  const band = { id: 'water', label: both('Su'), left: 0 }
  const name = 'Sulama kayıtları'
  const fits = (width: number, open: boolean | null): boolean =>
    fitsBand(name, { ...band, width, open })
  // where the name alone has just enough
  const width = Array.from({ length: 400 }, (_, i) => i).find((one) => fits(one, null)) ?? NaN
  expect([fits(width, null), fits(width, true), fits(width, false)]).toEqual([true, false, false])
  expect([fits(width + 27, false), fits(width + 28, false)]).toEqual([false, true])
})

describe('a group that opens folded and has none of its main columns left', () => {
  const left = TREE_COLUMNS.filter(({ path }) => !['prune.share', 'prune.result'].includes(path))

  it('stays folded and out of the table when somebody has hidden them', () => {
    const layout = layoutOf(left, NONE, WIDE, TREE_COLUMNS)
    expect(names(layout)).not.toContain('prune.day')
    expect(layout.bands.find(({ id }) => id === 'care.prune')).toBeUndefined()
  })

  it('once opened shows what is left of it, with nothing to fold to', () => {
    const layout = layoutOf(left, new Set(['care.prune']), WIDE, TREE_COLUMNS)
    expect(names(layout)).toContain('prune.day')
    expect(layout.bands.find(({ id }) => id === 'care.prune')?.open).toBeNull()
  })

  it('shows the others where the definition has none: nothing would be left to open it by', () => {
    const layout = layoutOf(left, NONE, WIDE)
    expect(names(layout)).toContain('prune.day')
    expect(layout.bands.find(({ id }) => id === 'care.prune')?.open).toBeNull()
    expect([...foldedGroups(left, NONE)]).toEqual(['care.water'])
  })
})
