import { expect, it } from 'vitest'
import { withMerged } from './merged-cells.ts'
import type { CellRange, SheetRow } from './read/contract.ts'

const row = (number: number, ...cells: SheetRow['cells']): SheetRow => ({
  ...{ number, hidden: false, cells },
})
const range = (from: string, to: string): CellRange => {
  const at = (cell: string): readonly [number, number] => [
    Number(cell.slice(1)),
    cell.charCodeAt(0) - 64,
  ]
  const [[fromRow, fromColumn], [toRow, toColumn]] = [at(from), at(to)]
  return { fromRow, fromColumn, toRow, toColumn }
}
const columnB = (rows: readonly SheetRow[]): readonly unknown[] =>
  rows.map(({ cells }) => cells[1] ?? null)

it('a merged cell says the same in every row it goes over, and nothing behind it', () => {
  const rows = [row(2, 'a', 'X'), row(3, 'b'), row(5, 'c'), row(6, 'd', 'Y'), row(7, 'e')]
  expect(columnB(withMerged(rows, [range('B2', 'B5')], 1))).toEqual(['X', 'X', 'X', 'Y', null])
  // in any order, and also over more than one column
  const two = [range('B6', 'C7'), range('B2', 'B3')]
  expect(columnB(withMerged(rows, two, 1))).toEqual(['X', 'X', null, 'Y', 'Y'])
  expect(withMerged(rows, two, 1)[1]?.cells).toEqual(['b', 'X'])
})

it('one of another column, of the heading or without a value says nothing', () => {
  const rows = [row(2, 'a'), row(3, 'b', 'X'), row(4, 'c')]
  expect(withMerged(rows, [range('A2', 'A4'), range('C2', 'C4')], 1)).toBe(rows)
  expect(columnB(withMerged(rows, [range('B1', 'B2')], 1))).toEqual([null, 'X', null])
  expect(columnB(withMerged(rows, [range('B2', 'B4')], 1))).toEqual([null, 'X', null])
})
