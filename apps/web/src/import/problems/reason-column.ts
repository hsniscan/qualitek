import type { Locale } from '../../messages.ts'
import { visible } from '../../grid/write/read-cell.ts'
import type { SheetRow } from '../read/contract.ts'

// The column this program adds to the file of the rows it did not write. When that file is uploaded again the column is
// taken out before anything looks at the headings: it goes nowhere, and the file is known as the one it came from.

/** Not a plain "Why": a file may have a column of its own that is called so. */
export const REASON_HEADINGS: Readonly<Record<Locale, string>> = {
  tr: 'Neden yazılmadı',
  en: 'Why it was not written',
}
const NAMES: ReadonlySet<string> = new Set(Object.values(REASON_HEADINGS))

/** `top`: so many of the first rows may be the heading. */
export function withoutReasons(rows: readonly SheetRow[], top: number): readonly SheetRow[] {
  const own = new Set(
    rows
      .slice(0, top)
      .flatMap(({ cells }) =>
        cells.flatMap((cell, at) =>
          typeof cell === 'string' && NAMES.has(visible(cell)) ? [at] : [],
        ),
      ),
  )
  if (own.size === 0) return rows
  return rows.flatMap((row) => {
    const cells = row.cells.map((cell, at) => (own.has(at) ? null : cell))
    const end = cells.findLastIndex((cell) => cell !== null) + 1
    // The reader leaves out a row that has nothing in it.
    return end === 0 ? [] : [{ ...row, cells: cells.slice(0, end) }]
  })
}
