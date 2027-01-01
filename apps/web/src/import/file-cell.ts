import { joinedParts, listedParts } from '@qualitek/engine/records'
import type { CellCode, CellRule } from '../grid/write/cell-rule.ts'
import type { PastedColumn, ColumnReading, Choices, PasteContext } from '../grid/paste/column.ts'
import { isPercentage, mayBeShare } from '../grid/paste/number-doubt.ts'
import { readPasted, type PasteCode, type PastedCell } from '../grid/paste/read-block.ts'
import { readCell, visible, withoutGuess } from '../grid/write/read-cell.ts'
import type { CellValue } from './read/contract.ts'

// A cell of the file as the field takes it (decision 0034 §3, §8). A text is read as a pasted one is (decision 0027);
// what the file holds as a number, a day or yes and no is no text, and none of the questions about texts is asked of it.

export type FileCode =
  | PasteCode
  | CellCode
  /** A formula that was saved without its result: there is nothing to write. */
  | 'no_value'
  /** Excel shows something else than the number, and what it shows is not certain. */
  | 'unclear_format'
  /** It names more records than there are empty places for (split-work.ts). */
  | 'no_room'

export type FileCell =
  | Exclude<PastedCell, { readonly kind: 'problem' }>
  | { readonly kind: 'problem'; readonly code: FileCode }

const problem = (code: FileCode): FileCell => ({ kind: 'problem', code })
const isNumeric = ({ type }: CellRule): boolean => type === 'number' || type === 'range'

/** With a point and no exponent. Excel keeps 15 digits: what is behind them came from its own arithmetic. */
function plain(value: number): string {
  const text = String(Number(value.toPrecision(15)))
  return text.includes('e')
    ? value.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 })
    : text
}

/** What a person sees in the cell, for the lists of the page and for a field of text. */
export function shownText(value: CellValue | undefined): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number') return plain(value)
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if ('date' in value) return value.date.replace('T', ' ')
  if ('error' in value) return value.error === 'no_value' ? '#NO_VALUE!' : value.error
  return 'text' in value ? value.text : plain(value.number)
}

const numberIn = (value: CellValue): number | null => {
  if (typeof value === 'number') return value
  return value !== null && typeof value === 'object' && 'number' in value ? value.number : null
}

/**
 * The cell as the questions see it. A number says nothing of the sign the texts beside it have, so only one that is
 * whole stands among them, and in a percentage also a part of one.
 */
export function evidenceText(
  value: CellValue | undefined,
  { rule, key }: Pick<PastedColumn, 'rule' | 'key'>,
): string {
  if (value === null || value === undefined) return ''
  const number = isNumeric(rule) ? numberIn(value) : null
  if (number === null) return shownText(value)
  const isTold = Number.isInteger(number) || isPercentage(rule) || key !== undefined
  // Never three decimals: nobody could say whether they are thousands.
  return isTold ? plain(number).replace(/(\.\d{3})$/u, '$10') : ''
}

/**
 * Several options as a file writes them: first as they are pasted, then part by part (decision 0034 §4: between `;`, the
 * ends of lines and `,`, and only where no option is called so between `/`, `+` and `&`). One part that is no option
 * leaves the cell as it is.
 */
function readOptions(
  text: string,
  { type, many }: CellRule,
  read: (text: string) => FileCell,
): FileCell {
  const whole = read(text)
  if (type !== 'choice' || many !== true || whole.kind !== 'problem') return whole
  const idsIn = (part: string): readonly string[] | null => {
    const cell = read(part)
    return cell.kind === 'value' && Array.isArray(cell.value)
      ? (cell.value as readonly string[])
      : null
  }
  const found = listedParts(text).flatMap((part): readonly (readonly string[] | null)[] => {
    const ids = idsIn(part)
    return ids === null ? joinedParts(part).map(idsIn) : [ids]
  })
  const ids = [...new Set(found.flatMap((one) => one ?? []))]
  return ids.length === 0 || found.includes(null) ? whole : { kind: 'value', value: ids }
}

export function readFileCell(
  value: CellValue | undefined,
  column: PastedColumn,
  reading: ColumnReading,
  choices: Pick<Choices, 'nothing'>,
  context: PasteContext,
): FileCell {
  if (value === null || value === undefined) return { kind: 'empty' }
  const { rule } = column
  if (typeof value === 'object') {
    if ('error' in value) return problem(value.error === 'no_value' ? 'no_value' : 'formula_error')
    if ('format' in value && !isNumeric(rule)) return problem('unclear_format')
    // A field of days keeps no hour.
    if ('date' in value && rule.type === 'date')
      return readPasted(value.date.slice(0, 10), column, reading, choices, context)
  }
  // The lines of a cell that names several links are told apart by the server (cell-parts.ts).
  if (rule.type === 'link' && rule.many === true && typeof value === 'string') {
    const text = visible(value)
    if (text.includes('\n')) return { kind: 'lookup', text }
  }
  const number = isNumeric(rule) ? numberIn(value) : null
  if (number === null)
    return readOptions(shownText(value), rule, (text) =>
      readPasted(text, column, reading, choices, context),
    )
  if (isPercentage(rule) && reading.percent === null && mayBeShare('', [number]))
    return problem('ambiguous_percent')
  const isShare = reading.percent === 'share'
  const sheet = { dateOrder: null, decimalSign: '.', isShare } as const
  const cell = withoutGuess(readCell(plain(number), rule, { ...context, sheet }))
  if (cell.kind === 'refused') return problem(cell.code)
  if (cell.kind === 'lookup') return cell
  return cell.value === null ? { kind: 'empty' } : { kind: 'value', value: cell.value }
}
