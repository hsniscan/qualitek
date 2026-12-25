import { describe, expect, it } from 'vitest'
import { TREE_COLUMNS } from '../test/grid-fixtures.ts'
import { columnAside, moveBy, isOfBrowser, rowsInPage, type Cell, type Pressed } from './keys.ts'
import { layoutOf, type Viewport } from './layout.ts'

const press = (key: string, held: Partial<Pressed> = {}): Pressed => ({
  key,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...held,
})
const EXTENT = { rows: 100, columns: 18, page: 20 }
const from = (row: number, column: number): Cell => ({ row, column })
const aside = (way: number): number => 6 + 5 * way

describe('the keys of the table (decision 0021, section 5)', () => {
  it.each([
    ['ArrowDown', {}, [4, 3], [5, 3]],
    ['ArrowUp', {}, [4, 3], [3, 3]],
    ['ArrowRight', {}, [4, 3], [4, 4]],
    ['ArrowLeft', {}, [4, 3], [4, 2]],
    // The headings stand over the first row, and only an arrow leads into them.
    ['ArrowUp', {}, [0, 3], [-1, 3]],
    ['ArrowDown', {}, [-1, 3], [0, 3]],
    ['ArrowUp', {}, [-1, 3], [-1, 3]],
    ['ArrowDown', {}, [99, 3], [99, 3]],
    ['ArrowRight', {}, [4, 17], [4, 17]],
    ['ArrowLeft', {}, [4, 0], [4, 0]],
    ['Home', {}, [4, 3], [4, 0]],
    ['End', {}, [4, 3], [4, 17]],
    ['Home', { ctrlKey: true }, [4, 3], [0, 0]],
    ['End', { ctrlKey: true }, [4, 3], [99, 17]],
    ['PageDown', {}, [4, 3], [24, 3]],
    ['PageDown', {}, [-1, 3], [20, 3]],
    ['PageDown', {}, [95, 3], [99, 3]],
    ['PageUp', {}, [30, 3], [10, 3]],
    ['PageUp', {}, [4, 3], [0, 3]],
    ['PageDown', { altKey: true }, [4, 3], [4, 11]],
    ['PageUp', { altKey: true }, [4, 9], [4, 1]],
  ] as const)('%s %o', (key, held, [row, column], [toRow, toColumn]) => {
    expect(moveBy(press(key, held), from(row, column), EXTENT, aside)).toEqual(
      from(toRow, toColumn),
    )
  })

  it.each([
    ['a', {}],
    ['Tab', {}],
    ['Enter', {}],
    ['Escape', {}],
    ['ArrowDown', { ctrlKey: true }],
    ['ArrowLeft', { altKey: true }],
    ['ArrowLeft', { metaKey: true }],
    // Kept for choosing several cells (6-5).
    ['ArrowDown', { shiftKey: true }],
  ] as const)('leaves %s %o to the browser', (key, held) => {
    expect(moveBy(press(key, held), from(4, 3), EXTENT, aside)).toBeNull()
  })

  it('goes nowhere but the headings in an empty table', () => {
    expect(moveBy(press('ArrowDown'), from(-1, 0), { ...EXTENT, rows: 0 }, aside)?.row).toBe(-1)
    expect(
      moveBy(press('End', { ctrlKey: true }), from(-1, 0), { ...EXTENT, rows: 0 }, aside)?.row,
    ).toBe(-1)
  })
})

describe('one screen to the side', () => {
  const layout = layoutOf(TREE_COLUMNS, new Set(), 700)
  const view: Viewport = { top: 0, left: 0, width: 700, height: 500 }

  it('leads through every column without passing over one', () => {
    let column = layout.frozenCount
    const stops = [column]
    while (column < layout.columns.length - 1) {
      const next = columnAside(layout, view, column, 1)
      const [here, there] = [layout.columns[column], layout.columns[next]]
      expect(next).toBeGreaterThan(column)
      expect((there?.left ?? 0) - (here?.left ?? 0)).toBeLessThanOrEqual(700 - layout.frozenWidth)
      column = next
      stops.push(column)
    }
    expect(stops.length).toBeGreaterThan(2)
  })

  it('goes back, and moves on also where a column is wider than the screen', () => {
    const last = layout.columns.length - 1
    expect(columnAside(layout, view, last, -1)).toBeLessThan(last)
    const slit = { ...view, width: layout.frozenWidth + 10 }
    expect(columnAside(layout, slit, 5, 1)).toBe(6)
    expect(columnAside(layout, slit, 5, -1)).toBe(4)
  })
})

it('a page is what fits under the headings, less one row to go on from', () => {
  expect(rowsInPage(872, 40)).toBe(19)
  expect(rowsInPage(80, 40)).toBe(1)
})

describe('what is of the browser, and not of the table', () => {
  const is = (key: string, held: Partial<Pressed> = {}, isThird = false): boolean =>
    isOfBrowser(press(key, held), isThird)
  const CTRL = { ctrlKey: true }
  const ALT = { altKey: true }

  it.each([
    ...['F1', 'F5', 'F12', 'Shift', 'AltGraph', 'Dead'].map((key) => [key, {}] as const),
    ...['r', 't', 'w', 'Tab', 'PageDown', 'c'].map((key) => [key, CTRL] as const),
    ...['Tab', 'ArrowLeft', 'd'].map((key) => [key, ALT] as const),
    ['r', { metaKey: true }] as const,
  ])('%s %j', (key, held) => {
    expect(is(key, held)).toBe(true)
  })
  it.each([
    ...['a', ' ', 'F2', 'Enter', 'Tab', 'Escape', 'Delete', 'End'].map((key) => [key, {}] as const),
    ...['z', 'Z', 'y', 'g', 'Home', 'ArrowDown'].map((key) => [key, CTRL] as const),
    ...['PageUp', 'PageDown'].map((key) => [key, ALT] as const),
  ])('not %s %j', (key, held) => {
    expect(is(key, held)).toBe(false)
  })
  it('nor a letter that is written with AltGr', () => {
    expect(is('@', { ...CTRL, ...ALT }, true)).toBe(false)
  })
})
