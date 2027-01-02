import { isClosed, rawValue } from '../grid/cell-value.ts'
import { textAt } from '../grid/marks/marks.ts'
import type { GridColumn, GridOption, GridRow } from '../grid/types.ts'
import { namedOptions } from '../grid/write/match-options.ts'
import { cellText } from '../import/read/cells.ts'
import type { CellValue } from '../import/read/contract.ts'
import { MAX_TEXT, serialOf } from '../import/problems/xlsx-writer.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { CLOSED_WORDS } from './own-sheet.ts'
import type { CellState } from './row-mark.ts'

// A value of a record as the cell of a file (decision 0035 §3): not as the table shows it but as an upload reads it
// again, to the same record and the same option.

export interface FileColumn extends GridColumn {
  /** A part of the number. */
  readonly key?: true | undefined
}
export interface CellWords {
  readonly locale: Locale
  readonly yes: string
  readonly no: string
  /** Of the project: a moment is written as the clock there shows it. */
  readonly timeZone: string
  readonly lists: Readonly<Record<string, readonly GridOption[]>>
}
export interface ExportedCell {
  /** As the reader gives it back. */
  readonly value: CellValue
  readonly state: CellState
  /** A text of an upload that does not fit the field. */
  readonly isMisfit: boolean
}
export type ExportRecord = Pick<GridRow, 'id' | 'values' | 'closed' | 'texts'>

const NO_OPTIONS: readonly GridOption[] = []
const LIST = '; '
/** Between the parts of a number, as the server writes it. */
const BETWEEN = ' / '
const DAY = /^\d{4}-\d{2}-\d{2}$/u

const own = (value: unknown, name: string): unknown =>
  typeof value === 'object' && value !== null && Object.hasOwn(value, name)
    ? (value as Readonly<Record<string, unknown>>)[name]
    : undefined

function momentCell(text: string, timeZone: string): CellValue {
  const at = new Date(text)
  if (Number.isNaN(at.getTime())) return text
  const shown = at.toLocaleString('sv-SE', { timeZone })
  return { date: shown.replace(' ', 'T').replace('T00:00:00', '') }
}

/** What each option is written as. A file has a few of them in millions of cells. */
const known = new WeakMap<readonly GridOption[], Map<string, string>>()
function optionText(id: string, options: readonly GridOption[], locale: Locale): string {
  const texts = known.get(options) ?? new Map<string, string>()
  known.set(options, texts)
  const name = `${locale} ${id}`
  const text = texts.get(name) ?? nameOf(id, options, locale)
  texts.set(name, text)
  return text
}
/** The name of an option, unless another one is called so: then its id, by which it is known as well. */
function nameOf(id: string, options: readonly GridOption[], locale: Locale): string {
  const option = options.find((one) => one.id === id)
  const text = labelText(option?.label ?? {}, locale, id)
  const named = namedOptions(
    options.map((one) => ({ ...one, active: one.active !== false })),
    text,
  )
  return named.length === 1 && named[0]?.id === id && !/[;\n]/u.test(text) ? text : id
}

/**
 * The whole number of a linked record, by which an upload finds that very one. Without the number of the record it
 * stands on where that is in the same row: SP-01 beside ISO-1, as people write it.
 */
function linkText(item: unknown, row: GridRow, columns: readonly FileColumn[]): string | null {
  const [key, label] = [own(item, 'key'), own(item, 'label')]
  if (typeof key !== 'string') return null
  if (typeof label !== 'string' || label === key) return key
  const isBeside = columns.some((column) => {
    if (column.key !== true || column.type !== 'link' || isClosed(row, column)) return false
    const items = own(rawValue(row, column), 'items')
    const [other, ...more] = Array.isArray(items) ? (items as readonly unknown[]) : []
    return more.length === 0 && key === `${String(own(other, 'key'))}${BETWEEN}${label}`
  })
  return isBeside ? label : key
}

/** Undefined: it is there, and this person is not told of it. */
function textOf(
  value: unknown,
  column: FileColumn,
  row: GridRow,
  columns: readonly FileColumn[],
  words: CellWords,
): string | undefined {
  if (typeof value === 'boolean') return value ? words.yes : words.no
  if (typeof value === 'number') return String(value)
  if (typeof value === 'string')
    return column.type === 'choice'
      ? optionText(value, words.lists[column.list ?? ''] ?? NO_OPTIONS, words.locale)
      : value
  const [from, to] = [own(value, 'from'), own(value, 'to')]
  if (typeof from === 'number' && typeof to === 'number') return `${String(from)} - ${String(to)}`
  const name = own(value, 'name')
  return linkText(value, row, columns) ?? (typeof name === 'string' ? name : undefined)
}

function written(
  value: unknown,
  column: FileColumn,
  row: GridRow,
  columns: readonly FileColumn[],
  words: CellWords,
): CellValue | undefined {
  if (value === undefined || value === null || value === '') return null
  if (typeof value === 'number') return value
  if (typeof value === 'string') {
    if (column.type === 'datetime') return momentCell(value, words.timeZone)
    if ((column.type === 'date' || column.type === 'computed') && DAY.test(value))
      // Excel has no day before 1900.
      return serialOf(value) === null ? value : { date: value }
  }
  const several = own(value, 'several') ?? own(value, 'items') ?? value
  if (!Array.isArray(several)) return textOf(value, column, row, columns, words)
  const all = (several as readonly unknown[]).flat()
  // Rows of a table inside the record: how many there are, as the table says it.
  if (column.type === 'table') return all.length === 0 ? null : all.length
  const isHidden = own(value, 'hasHidden') === true
  const [only] = all
  // What stands on one linked record is a value like that of the record itself.
  if (own(value, 'several') !== undefined && all.length === 1 && !isHidden)
    return written(only, column, row, columns, words)
  const texts = all.map((one) => textOf(one, column, row, columns, words))
  const closed = isHidden || texts.includes(undefined) ? [CLOSED_WORDS[words.locale]] : []
  const told = [...texts.filter((text) => text !== undefined), ...closed]
  if (told.length === closed.length && closed.length > 0) return undefined
  return told.join(LIST)
}

/** Half of a character is none. */
const cut = (text: string): string => text.slice(0, MAX_TEXT).replace(/[\uD800-\uDBFF]$/u, '')

/** `columns`: all of the file. */
export function exportedCell(
  record: ExportRecord,
  column: FileColumn,
  columns: readonly FileColumn[],
  words: CellWords,
): ExportedCell {
  const row: GridRow = { ...record, version: 0, key: '' }
  const closed: ExportedCell = {
    value: CLOSED_WORDS[words.locale],
    state: 'closed',
    isMisfit: false,
  }
  if (isClosed(row, column)) return closed
  const value = written(rawValue(row, column), column, row, columns, words)
  if (value === undefined) return closed
  const misfit = value === null ? textAt(row, column.path) : undefined
  const isMisfit = misfit !== undefined
  const shown = misfit ?? value
  if (typeof shown !== 'string') return { value: shown, state: 'value', isMisfit }
  const text = cellText(shown.replace(/[\uFFFE\uFFFF]/gu, ''))
  if (text === null || text.length <= MAX_TEXT) return { value: text, state: 'value', isMisfit }
  return { value: cellText(cut(text)), state: 'cut', isMisfit }
}
