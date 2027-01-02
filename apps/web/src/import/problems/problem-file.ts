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
  /** As Excel counts them. */
  readonly number: number
  readonly cells: readonly CellValue[]
  /** Its number is not whole: in the new file the row above it is another one, and must not lend it a part. */
  readonly isApart: boolean
  /** `of`: what was to be opened for the row, where the reason is about that. */
  readonly refused: readonly { readonly why: Refused; readonly of: string }[]
  readonly left: readonly LeftReason[]
  /** Its second record waits for that of the row (`WaitingRow`). */
  readonly isWaiting: boolean
}
/** The name of the words for a record that waits. */
export const WAITING = 'waiting'
/** One with its reasons in words. */
export interface ReasonedRow extends Pick<ProblemRow, 'number' | 'cells' | 'isApart'> {
  readonly why: string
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
  readonly rows: Iterable<ReasonedRow>
  readonly locale: Locale
}

export const reasoned = (
  { number, cells, isApart, refused, left, isWaiting }: ProblemRow,
  texts: ReasonTexts,
): ReasonedRow => ({
  ...{ number, cells, isApart },
  why: [
    ...refused.map(({ why, of }) => {
      const text = texts.get(refusedName(why)) ?? ''
      return of === '' ? text : `${of}: ${text}`
    }),
    ...left.map((one) => texts.get(leftName(one)) ?? ''),
    ...(isWaiting ? [texts.get(WAITING) ?? ''] : []),
  ].join('\n'),
})

/** A row stands once, with the reasons of both its records. `cellsOf`: with what a cell above says of its number. */
export function inOneFile(
  first: readonly ReasonedRow[],
  second: readonly ReasonedRow[],
  cellsOf: (row: number) => readonly CellValue[],
): readonly ReasonedRow[] {
  const all = new Map(first.map((row) => [row.number, row]))
  for (const row of second) {
    const { number } = row
    const other = all.get(number)
    const own = cellsOf(number)
    all.set(number, {
      number,
      cells: Array.from(
        { length: Math.max(own.length, row.cells.length) },
        (_, at) => own[at] ?? row.cells[at] ?? null,
      ),
      isApart: row.isApart || other?.isApart === true,
      why: other === undefined ? row.why : `${other.why}\n${row.why}`,
    })
  }
  return [...all.values()].toSorted((a, b) => a.number - b.number)
}

export function problemFile({ name, top, hasHeading, width, rows, locale }: ProblemSheet): Blob {
  const withLast = (cells: readonly CellValue[], last: CellValue): readonly CellValue[] => [
    ...Array.from({ length: width }, (_, at) => cells[at] ?? null),
    last,
  ]
  function* all(): Iterable<{ readonly cells: readonly CellValue[]; readonly isApart?: boolean }> {
    const heading = REASON_HEADINGS[locale]
    const last = hasHeading ? top.length - 1 : -1
    for (const [at, { cells }] of top.entries())
      yield at === last ? { cells: withLast(cells, heading) } : { cells }
    if (!hasHeading) yield { cells: withLast([], heading) }
    for (const row of rows) yield { cells: withLast(row.cells, row.why), isApart: row.isApart }
  }
  return writeXlsx({ name, rows: all(), wide: width + 1 })
}
