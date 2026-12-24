import { LIMITS } from '@qualitek/engine/records'
import { visible } from '../write/read-cell.ts'

// From the plain text a worksheet puts on the clipboard to its cells (decision 0027, section 5). A text that could be
// two different blocks is not read: a value in the column beside its own looks as good as a right one.

/** Of what the server takes in one request; the rows of headings come on top. */
const ROWS = LIMITS.batch.records
const HEADING_ROWS = 2
/** Of a row that is copied as a whole. */
const SHEET_COLUMNS = 16_384
const CHARACTERS = 4_000_000

export const PASTE_LIMITS = {
  /** Without the tabs. A thousand rows of a hundred columns with forty characters in each fit. */
  characters: CHARACTERS,
  /** Asked before anything is read: whole rows bring a tab for each of their cells, also of the empty ones. */
  withTabs: CHARACTERS + (ROWS + HEADING_ROWS) * SHEET_COLUMNS,
  rows: ROWS,
  headingRows: HEADING_ROWS,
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
      /** With the empty columns at the end: the next part of the worksheet is copied as wide, whatever is empty in it. */
      readonly copiedWidth: number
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
const TAB = 9

/** A row as it was copied: `width` counts also the empty cells at its end, which `cells` leaves out. */
interface Line {
  readonly cells: readonly string[]
  readonly width: number
}

interface Scanned {
  readonly lines: readonly Line[]
  /** Whether marks were taken for those around a cell of several lines. */
  readonly hasQuoted: boolean
}

/**
 * Each character is looked at a fixed number of times: a mark that closes nothing ends the search of the one before.
 * `areLetters`: every mark is a sign of its cell.
 */
function scan(text: string, areLetters = false): Scanned | 'unclear' {
  const lines: Line[] = []
  let cells: string[] = []
  let hasQuoted = false
  let at = 0
  for (;;) {
    // A whole row that is copied has sixteen thousand of these behind its last cell.
    const from = at
    while (text.charCodeAt(at) === TAB) at += 1
    const isRowEnd = at >= text.length || isLineEnd(text.charAt(at))
    if (!isRowEnd) {
      for (let empty = from; empty < at; empty += 1) cells.push('')
      const end = !areLetters && text.charAt(at) === '"' ? quotedEnd(text, at) : null
      if (end === null) {
        CELL_END.lastIndex = at
        const next = CELL_END.exec(text)?.index ?? text.length
        cells.push(text.slice(at, next))
        at = next
      } else {
        const inside = text.slice(at + 1, end - 1)
        // A cell that is only `"` ("as above") ends a row and one like `6"` begins the next: they look like one cell.
        // Windows ends its rows with two signs and the lines of a cell with one: these are two rows.
        if (isLineEnd(inside.charAt(0)) || inside.includes('\r\n')) return 'unclear'
        cells.push(inside.replaceAll('""', '"'))
        hasQuoted = true
        at = end
      }
      if (text.charCodeAt(at) === TAB) {
        at += 1
        continue
      }
    }
    lines.push({ cells, width: isRowEnd ? cells.length + at - from + 1 : cells.length })
    cells = []
    at += text.startsWith('\r\n', at) ? 2 : 1
    // The end of the last row begins no other.
    if (at >= text.length) return { lines, hasQuoted }
  }
}

/** Without the rows at the end that have nothing in them. */
function withoutLastBlanks(lines: readonly Line[]): readonly Line[] {
  let to = lines.length
  while (to > 0 && isBlankRow(lines[to - 1]?.cells ?? [])) to -= 1
  return lines.slice(0, to)
}

const isEven = (lines: readonly Line[]): boolean =>
  lines.every(({ width }) => width === lines[0]?.width)

/**
 * Where rows end with one sign, as the lines of a cell do, nothing tells the marks around a cell from those of two
 * cells below each other. If the block is one also with its marks as letters, nobody knows which was copied.
 */
function mayBeLetters(text: string): boolean {
  if (text.includes('\r\n')) return false
  const other = scan(text, true)
  return other !== 'unclear' && isEven(withoutLastBlanks(other.lines))
}

/** Of a whole row that was copied the cells after its last column are empty. */
function usedWidth(lines: readonly Line[]): number {
  return lines.reduce((widest, { cells }) => {
    let used = cells.length
    while (used > widest && isBlankText(cells[used - 1] ?? '')) used -= 1
    return Math.max(widest, used)
  }, 0)
}

function tabsIn(text: string): number {
  let count = 0
  for (let at = 0; at < text.length; at += 1) if (text.charCodeAt(at) === TAB) count += 1
  return count
}

/** How many characters there are, where they are too many. */
function tooLong(text: string): number | null {
  const { length } = text
  if (length <= PASTE_LIMITS.characters) return null
  if (length > PASTE_LIMITS.withTabs) return length
  const own = length - tabsIn(text)
  return own > PASTE_LIMITS.characters ? own : null
}

export function readClipboard(copied: string): Clipboard {
  const long = tooLong(copied)
  if (long !== null) return refused('too_long', long)
  const text = copied.replace(/^\uFEFF/u, '')
  const found = scan(text)
  if (found === 'unclear' || (found.hasQuoted && mayBeLetters(text))) {
    return refused('unclear_quotes')
  }
  const [first] = found.lines
  if (found.lines.length === 1 && first?.width === 1) {
    const [cell = ''] = first.cells
    return isBlankText(cell) ? refused('empty') : { kind: 'one', text: cell }
  }
  const lines = withoutLastBlanks(found.lines)
  if (first === undefined || lines.length === 0) return refused('empty')
  if (!isEven(lines)) return refused('uneven_rows')
  const filled = lines.filter(({ cells }) => !isBlankRow(cells)).length
  if (filled > PASTE_LIMITS.rows + PASTE_LIMITS.headingRows) return refused('too_many_rows', filled)
  const width = usedWidth(lines)
  if (width > PASTE_LIMITS.columns) return refused('too_many_columns', width)
  const rows = lines.map(({ cells }) => Array.from({ length: width }, (_, at) => cells[at] ?? ''))
  return { kind: 'block', rows, width, copiedWidth: first.width }
}
