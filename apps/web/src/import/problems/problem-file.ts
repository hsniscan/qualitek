import type { Locale } from '../../messages.ts'
import type { CellValue } from '../read/contract.ts'
import type { LeftCell, Refused } from '../sheet-work.ts'
import { REASON_HEADINGS } from './reason-column.ts'
import { writeXlsx } from './xlsx-writer.ts'

// The rows of a file of which something is not written, as a file of their own (decision 0034, 8-6). The page puts each
// reason into words, with the very functions its lists use, and the Worker, which has the rows, makes the file.

export type LeftReason = Pick<LeftCell, 'code' | 'path' | 'column'>
/** Each reason once, by the name under which the page gives its words back. */
export interface ProblemReasons {
  readonly refused: ReadonlyMap<string, Refused>
  readonly left: ReadonlyMap<string, LeftReason>
}
export type ReasonTexts = ReadonlyMap<string, string>

export interface ProblemRow {
  readonly cells: readonly CellValue[]
  /** Its number is not whole: in the new file the row above it is another one, and must not lend it a part. */
  readonly isApart: boolean
  /** `of`: what was to be opened for the row, where the reason is about that. */
  readonly refused: readonly { readonly why: Refused; readonly of: string }[]
  readonly left: readonly LeftReason[]
}

const refusedName = ({ code, fields }: Refused): string =>
  JSON.stringify([code, fields.map((field) => [field.path, field.code])])
const leftName = ({ code, path, column }: LeftReason): string =>
  JSON.stringify([code, path, column])

export function reasonsOf(rows: Iterable<ProblemRow>): ProblemReasons {
  const refused = new Map<string, Refused>()
  const left = new Map<string, LeftReason>()
  for (const row of rows) {
    for (const { why } of row.refused) refused.set(refusedName(why), why)
    for (const { code, path, column } of row.left) {
      const one = { code, path, column }
      left.set(leftName(one), one)
    }
  }
  return { refused, left }
}

export interface ProblemSheet {
  readonly name: string
  /** The file down to its heading: by what stands over a heading it is known as well. */
  readonly top: readonly { readonly cells: readonly CellValue[] }[]
  readonly hasHeading: boolean
  /** Of the file. */
  readonly width: number
  readonly rows: Iterable<ProblemRow>
  readonly locale: Locale
}

export function problemFile(
  { name, top, hasHeading, width, rows, locale }: ProblemSheet,
  texts: ReasonTexts,
): Blob {
  const withLast = (cells: readonly CellValue[], last: CellValue): readonly CellValue[] => [
    ...Array.from({ length: width }, (_, at) => cells[at] ?? null),
    last,
  ]
  const why = ({ refused, left }: ProblemRow): string =>
    [
      ...refused.map(({ why: one, of }) => {
        const text = texts.get(refusedName(one)) ?? ''
        return of === '' ? text : `${of}: ${text}`
      }),
      ...left.map((one) => texts.get(leftName(one)) ?? ''),
    ].join('\n')
  function* all(): Iterable<{ readonly cells: readonly CellValue[]; readonly isApart?: boolean }> {
    const heading = REASON_HEADINGS[locale]
    const last = hasHeading ? top.length - 1 : -1
    for (const [at, { cells }] of top.entries())
      yield at === last ? { cells: withLast(cells, heading) } : { cells }
    if (!hasHeading) yield { cells: withLast([], heading) }
    for (const row of rows) yield { cells: withLast(row.cells, why(row)), isApart: row.isApart }
  }
  return writeXlsx({ name, rows: all(), wide: width + 1 })
}
