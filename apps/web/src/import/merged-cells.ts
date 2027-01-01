import type { CellRange, SheetRow } from './read/contract.ts'

/**
 * The rows with what a merged cell of a column says in every row it goes over: Excel keeps it in the first one only, and
 * shows it over all of them. Said by the file itself, where taking the row above for an empty cell would be a guess.
 * `at` counts the columns from 0, as the cells of a row do. A cell whose first row is not among these says nothing: it is of the heading.
 */
export function withMerged(
  rows: readonly SheetRow[],
  merges: readonly CellRange[],
  at: number,
): readonly SheetRow[] {
  // A range counts its columns from 1.
  const own = merges
    .filter(({ fromColumn, toColumn }) => fromColumn <= at + 1 && at + 1 <= toColumn)
    .toSorted((a, b) => a.fromRow - b.fromRow)
  if (own.length === 0) return rows
  let next = 0
  let over: { readonly to: number; readonly cell: SheetRow['cells'][number] } | null = null
  return rows.map((row) => {
    while (next < own.length && (own[next]?.fromRow ?? 0) <= row.number) {
      const one = own[next]
      next += 1
      over =
        one === undefined
          ? null
          : {
              to: one.toRow,
              cell: one.fromRow === row.number ? (row.cells[one.fromColumn - 1] ?? null) : null,
            }
    }
    if (over === null || row.number > over.to || over.cell === null) return row
    if ((row.cells[at] ?? null) !== null) return row
    const cells = Array.from({ length: Math.max(row.cells.length, at + 1) }, (_, i) =>
      i === at ? (over?.cell ?? null) : (row.cells[i] ?? null),
    )
    return { ...row, cells }
  })
}
