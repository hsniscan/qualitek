import type { CellCode } from '../write/cell-rule.ts'
import {
  readCell,
  visible,
  withoutGuess,
  type CellValue,
  type ReadContext,
} from '../write/read-cell.ts'
import { readSheetDay, type SheetDayCode } from '../write/read-day.ts'
import type { Answers } from './answers.ts'
import { UNREAD, type ColumnReading, type PasteContext, type PastedColumn } from './column.ts'
import type { Doubts } from './doubts.ts'
import type { PastedRow } from './headings.ts'
import { keyPartsOf, type KeyPart, type KeyPartCode } from './key-parts.ts'
import { hasPercentSign, isPercentage, mayBeShare } from './number-doubt.ts'
import { isBlankText } from './clipboard.ts'
import { meansNothing, sheetFault, type SheetFault } from './sheet-fault.ts'

// Every cell of a pasted block as it would be written, or why it would not (decision 0027, section 6). Plain data for
// the preview: it writes nothing, and it holds codes, not sentences.

/** What is wrong with a cell of a paste beside what may be wrong with one that is typed. */
export type PasteCode =
  | SheetFault
  | Exclude<SheetDayCode, 'invalid_date'>
  /** The number of a day: the worksheet shows the column as a number. */
  | 'serial_day'
  /** It says something else than what the person said of the column. */
  | 'other_decimal_sign'
  | 'ambiguous_percent'
  /** "-" or "N/A" before anybody said what it means. */
  | 'nothing_not_said'

export type PastedCell =
  /** Nothing is written: what the program has stays (question 1 of the decision). */
  | { readonly kind: 'empty' }
  | { readonly kind: 'value'; readonly value: CellValue; readonly isAhead?: true }
  /** The server is asked which record, party or person is meant. */
  | { readonly kind: 'lookup'; readonly text: string }
  | { readonly kind: 'problem'; readonly code: PasteCode | CellCode }

export type RowCode = KeyPartCode | 'key_part_problem'

export interface ReadRow {
  readonly row: number
  /** By the path of the column. */
  readonly cells: Readonly<Record<string, PastedCell>>
  /** Parts of the number that stand further up in the worksheet: the preview marks them. */
  readonly fromAbove: readonly string[]
  /** Why nothing of this row can be written; none: its number was read. */
  readonly code?: RowCode
}

const problem = (code: PasteCode | CellCode): PastedCell => ({ kind: 'problem', code })
const EMPTY: PastedCell = { kind: 'empty' }
/** Since 1927; six digits may be a day written in one. */
const SERIAL_DAY = /^\d{5}(?:[.,]\d+)?$/u

function dayCode(text: string, today: string, reading: ColumnReading): PasteCode | null {
  const seen = visible(text)
  if (SERIAL_DAY.test(seen)) return 'serial_day'
  const read = readSheetDay(seen, today, reading.dateOrder)
  return 'code' in read && read.code !== 'invalid_date' ? read.code : null
}

/** Whether what stands in this cell depends on an answer about shares that nobody gave. */
function isUnclearShare(text: string, column: PastedColumn, context: ReadContext): boolean {
  const { type } = column.rule
  const cell = readCell(text, { type, required: false, unit: '%' }, context)
  if (cell.kind !== 'value') return false
  const { value } = cell
  if (typeof value === 'number') return mayBeShare(text, [value])
  return (
    value !== null &&
    typeof value === 'object' &&
    'from' in value &&
    mayBeShare(text, [value.from, value.to])
  )
}

export function readPasted(
  text: string,
  column: PastedColumn,
  reading: ColumnReading,
  { nothing }: Pick<Answers, 'nothing'>,
  { locale, today }: PasteContext,
): PastedCell {
  const { rule } = column
  if (isBlankText(text)) return EMPTY
  const fault = sheetFault(text)
  if (fault !== null) return problem(fault)
  if (meansNothing(text, rule)) {
    if (nothing === null) return problem('nothing_not_said')
    if (nothing === 'empty') return EMPTY
  }
  const day = rule.type === 'date' ? dayCode(text, today, reading) : null
  if (day !== null) return problem(day)
  const { dateOrder, decimalSign, percent } = reading
  const isShare = percent === 'share' && !hasPercentSign(text)
  const context = { locale, today, sheet: { dateOrder, decimalSign, isShare } }
  if (isPercentage(rule) && percent === null && isUnclearShare(text, column, context)) {
    return problem('ambiguous_percent')
  }
  const cell = withoutGuess(readCell(text, rule, context))
  if (cell.kind === 'refused') {
    const isOther = cell.code === 'ambiguous_number' && decimalSign !== null
    return problem(isOther ? 'other_decimal_sign' : cell.code)
  }
  if (cell.kind === 'lookup') return cell
  if (cell.value === null) return EMPTY
  const { value, isAhead } = cell
  return isAhead ? { kind: 'value', value, isAhead } : { kind: 'value', value }
}

/** The first thing that keeps the row from having a number. */
function rowCode(
  parts: Readonly<Record<string, KeyPart>>,
  cells: Readonly<Record<string, PastedCell>>,
): RowCode | undefined {
  const codes = Object.values(parts).flatMap(({ code }) => code ?? [])
  // What the person decided comes before what is wrong besides.
  if (codes.includes('key_part_left_out')) return 'key_part_left_out'
  const [first] = codes
  if (first !== undefined) return first
  const isWrong = Object.keys(parts).some((path) => cells[path]?.kind === 'problem')
  return isWrong ? 'key_part_problem' : undefined
}

/** The rows that have something in them, in their order. */
export function readBlock(
  rows: readonly PastedRow[],
  columns: readonly PastedColumn[],
  answers: Answers,
  { readings }: Doubts,
  context: PasteContext,
): readonly ReadRow[] {
  const keyParts = keyPartsOf(rows, columns, answers)
  // The same text of the same column is read once: a worksheet repeats itself.
  const readers = columns.map((column) => {
    const known = new Map<string, PastedCell>()
    const reading = readings[column.path] ?? UNREAD
    const read = (text: string): PastedCell => {
      const before = known.get(text)
      if (before !== undefined) return before
      const cell = readPasted(text, column, reading, answers, context)
      known.set(text, cell)
      return cell
    }
    return { ...column, read }
  })
  return rows.flatMap(({ row, cells: texts, isBlank }): readonly ReadRow[] => {
    if (isBlank) return []
    const parts = keyParts.get(row) ?? {}
    const cells = Object.fromEntries(
      readers.map(({ path, at, read }) => [path, read(parts[path]?.text ?? texts[at] ?? '')]),
    )
    const fromAbove = Object.entries(parts).flatMap(([path, { isFromAbove }]) =>
      isFromAbove ? [path] : [],
    )
    const code = rowCode(parts, cells)
    return [{ row, cells, fromAbove, ...(code === undefined ? {} : { code }) }]
  })
}
