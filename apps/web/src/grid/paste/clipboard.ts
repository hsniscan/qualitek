import { LIMITS } from '@qualitek/engine/records'
import { visible } from '../write/read-cell.ts'

// From the plain text a worksheet puts on the clipboard to its cells (decision 0027, section 5). A text that could be
// two different blocks is not read: a value in the column beside its own looks as good as a right one.

export const PASTE_LIMITS = {
  /** Asked before anything is read. A thousand rows of a hundred columns with forty characters in each fit. */
  characters: 4_000_000,
  /** Of what the server takes in one request; the rows of headings come on top. */
  rows: LIMITS.batch.records,
  headingRows: 2,
  columns: 500,
} as const

export type ClipboardCode =
  | 'empty'
  | 'too_long'
  | 'too_many_rows'
  | 'too_many_columns'
  /** The rows do not have the same number of cells: one of them had a tab in it. */
  | 'uneven_rows'
  /** Quotation marks that may stand around several lines, or be the signs of several cells. */
  | 'unclear_quotes'

export type Clipboard =
  /** What was copied is one cell: it is written as if it were typed. */
  | { readonly kind: 'one'; readonly text: string }
  /** Every row has `width` cells, as they were copied. Empty rows and columns stay inside and are gone at the end. */
  | {
      readonly kind: 'block'
      readonly rows: readonly (readonly string[])[]
      readonly width: number
    }
  | {
      readonly kind: 'refused'
      readonly code: ClipboardCode
      /** How many characters, rows or columns there are where there are too many. */
      readonly count?: number
    }

const refused = (code: ClipboardCode, count?: number): Clipboard =>
  count === undefined ? { kind: 'refused', code } : { kind: 'refused', code, count }

/** Most cells: told at once, a block has a hundred thousand. */
const PLAIN = /[\da-z]/iu
/** Nothing that can be seen: a worksheet also copies blanks nobody typed. */
export const isBlankText = (text: string): boolean =>
  text === '' || (!PLAIN.test(text) && visible(text) === '')
export const isBlankRow = (cells: readonly string[]): boolean => cells.every(isBlankText)

const isLineEnd = (sign: string): boolean => sign === '\n' || sign === '\r'
const endsCell = (sign: string): boolean => sign === '\t' || sign === '' || isLineEnd(sign)

/** The place after the closing mark of a cell of several lines that begins at `from`; null: its mark is a letter. */
function quotedEnd(text: string, from: number): number | null {
  let hasLines = false
  for (let at = from + 1; at < text.length; at += 1) {
    const sign = text.charAt(at)
    if (sign === '\t') return null
    if (isLineEnd(sign)) hasLines = true
    if (sign !== '"') continue
    if (text.charAt(at + 1) === '"') {
      at += 1
      continue
    }
    const isCell =
      hasLines && endsCell(text.charAt(at + 1)) && !isBlankText(text.slice(from + 1, at))
    return isCell ? at + 1 : null
  }
  return null
}

const CELL_END = /[\t\r\n]/gu

type Rows = readonly (readonly string[])[]

/** Each character is looked at a fixed number of times: a mark that closes nothing ends the search of the one before. */
function scan(text: string): Rows | 'unclear' {
  const rows: string[][] = [[]]
  let at = 0
  for (;;) {
    const row = rows.at(-1) ?? []
    const end = text.charAt(at) === '"' ? quotedEnd(text, at) : null
    if (end === null) {
      CELL_END.lastIndex = at
      const next = CELL_END.exec(text)?.index ?? text.length
      row.push(text.slice(at, next))
      at = next
    } else {
      // A cell that is only `"` ("as above") ends a row and one like `6"` begins the next: they look like one cell.
      if (isLineEnd(text.charAt(at + 1))) return 'unclear'
      row.push(text.slice(at + 1, end - 1).replaceAll('""', '"'))
      at = end
    }
    if (at >= text.length) return rows
    const isRowEnd = text.charAt(at) !== '\t'
    at += text.startsWith('\r\n', at) ? 2 : 1
    if (!isRowEnd) continue
    // The end of the last row begins no other.
    if (at >= text.length) return rows
    rows.push([])
  }
}

/** Without the rows at the end that have nothing in them. */
function withoutLastBlanks(rows: Rows): Rows {
  let to = rows.length
  while (to > 0 && isBlankRow(rows[to - 1] ?? [])) to -= 1
  return rows.slice(0, to)
}

/** Of a whole row that was copied the cells after its last column are empty. */
function usedWidth(rows: Rows, width: number): number {
  let used = width
  while (used > 0 && rows.every((cells) => isBlankText(cells[used - 1] ?? ''))) used -= 1
  return used
}

export function readClipboard(text: string): Clipboard {
  if (text.length > PASTE_LIMITS.characters) return refused('too_long', text.length)
  const found = scan(text.replace(/^\uFEFF/u, ''))
  if (found === 'unclear') return refused('unclear_quotes')
  const [first = []] = found
  if (found.length === 1 && first.length === 1) {
    const [cell = ''] = first
    return isBlankText(cell) ? refused('empty') : { kind: 'one', text: cell }
  }
  const rows = withoutLastBlanks(found)
  if (rows.length === 0) return refused('empty')
  if (rows.some((cells) => cells.length !== first.length)) return refused('uneven_rows')
  const filled = rows.filter((cells) => !isBlankRow(cells)).length
  if (filled > PASTE_LIMITS.rows + PASTE_LIMITS.headingRows) return refused('too_many_rows', filled)
  const width = usedWidth(rows, first.length)
  if (width > PASTE_LIMITS.columns) return refused('too_many_columns', width)
  return { kind: 'block', rows: rows.map((cells) => cells.slice(0, width)), width }
}
