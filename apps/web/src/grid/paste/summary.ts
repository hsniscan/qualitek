import { foldKey } from '@qualitek/engine/records'
import { visible } from '../write/read-cell.ts'
import type { CellCode } from '../write/cell-rule.ts'
import type { PastedColumn } from './column.ts'
import type { PastedRow } from './headings.ts'
import type { PasteCode, PastedCell, ReadRow, RowCode } from './read-block.ts'

// What the preview counts (decision 0027, section 8). Whether a record is new or there already is not known here:
// nobody has asked the server.

/**
 * `left`: nothing of the row can be written; `not_new`: only a record that is there already can take it; `partly`: some
 * of its cells cannot be written.
 */
export type RowState = 'read' | 'partly' | 'not_new' | 'left'

/** The cell of a column every record needs has nothing that could be written. */
const isLacking = ({ cells }: ReadRow, { path, key, rule }: PastedColumn): boolean => {
  const kind = cells[path]?.kind
  return key === undefined && rule.required && (kind === 'problem' || kind === 'empty')
}

/**
 * No new record can be made of the row (decision 0027, section 3): it says so itself, whatever the reason. That is how
 * a line of the worksheet that is none of the records of this table is known. A column that was not copied says nothing.
 */
export const lacksRequired = (row: ReadRow, columns: readonly PastedColumn[]): boolean =>
  row.code === undefined && columns.some((column) => isLacking(row, column))

const hasWrong = ({ cells }: ReadRow): boolean =>
  Object.values(cells).some(({ kind }) => kind === 'problem')

export function stateOf(row: ReadRow, columns: readonly PastedColumn[]): RowState {
  if (row.code !== undefined) return 'left'
  if (lacksRequired(row, columns)) return 'not_new'
  return hasWrong(row) ? 'partly' : 'read'
}

export interface FoundTexts {
  /** The most frequent first. */
  readonly texts: readonly { readonly text: string; readonly count: number }[]
  /** How many others there are. */
  readonly others: number
}

/** The same thing that is wrong in one column, or with the number of a row. */
export type ProblemGroup =
  | (FoundTexts & {
      readonly kind: 'cell'
      readonly path: string
      readonly code: PasteCode | CellCode
      readonly count: number
      readonly firstRow: number
    })
  | {
      readonly kind: 'row'
      readonly code: RowCode
      readonly count: number
      readonly firstRow: number
    }

export interface Continued {
  readonly count: number
  /** The first of them, each with the number it goes on from. */
  readonly shown: readonly { readonly number: string; readonly of: string }[]
}

export interface NotNew {
  readonly count: number
  /** The columns whose cells are the reason. */
  readonly paths: readonly string[]
}

export interface Summary {
  readonly rows: number
  readonly states: Readonly<Record<RowState, number>>
  /** Rows whose number was read and that have a cell to correct. */
  readonly withWrong: number
  readonly notNew: NotNew | null
  /** Parts a number may be without that are empty in every row: nobody was asked why. */
  readonly emptyParts: readonly string[]
  /** Cells of the rows whose number was read. */
  readonly filled: number
  readonly empty: number
  /** Cells that cannot be written as they are, in any row. */
  readonly wrong: number
  readonly problems: readonly ProblemGroup[]
  readonly continued: Continued | null
  /** Days after today, by the path of the column. */
  readonly ahead: Readonly<Record<string, number>>
  /** The columns whose texts name records, parties or people: nobody has looked for them yet. */
  readonly notLookedUp: readonly string[]
}

const SHOWN_TEXTS = 4

interface Wrong {
  readonly path: string
  readonly code: PasteCode | CellCode
  readonly firstRow: number
  readonly texts: Map<string, number>
}

function cellGroup({ path, code, firstRow, texts }: Wrong): ProblemGroup {
  const all = [...texts].map(([text, count]) => ({ text, count }))
  const shown = all.toSorted((a, b) => b.count - a.count).slice(0, SHOWN_TEXTS)
  return {
    ...{ kind: 'cell', path, code, firstRow, texts: shown, others: all.length - shown.length },
    count: all.reduce((sum, { count }) => sum + count, 0),
  }
}

const textIn = (cell: PastedCell | undefined): string => {
  if (cell?.kind === 'lookup') return cell.text
  return cell?.kind === 'value' && typeof cell.value === 'string' ? cell.value : ''
}

const DIGIT = /^\d/u

/**
 * Rows whose number is that of another row with something after it that begins with no digit: W04R1 beside W04. What
 * the rest means nobody here knows: the person is shown them and says which are records of their own (decision 0027,
 * section 3). Those no record can be made of are told apart.
 */
export function continuedNumbers(
  rows: readonly ReadRow[],
  columns: readonly PastedColumn[],
): Continued | null {
  const parts = columns.filter(({ key }) => key !== undefined)
  const last = parts.at(-1)
  if (last === undefined) return null
  const numbers = rows
    .filter(({ code }) => code === undefined)
    .map((row) => ({
      canBeNew: !lacksRequired(row, columns),
      before: JSON.stringify(
        parts.slice(0, -1).map(({ path }) => foldKey(textIn(row.cells[path]))),
      ),
      text: textIn(row.cells[last.path]),
    }))
  const known = new Map(numbers.map(({ before, text }) => [before + foldKey(text), text]))
  const found = numbers.flatMap(({ canBeNew, before, text }) => {
    if (!canBeNew) return []
    const folded = foldKey(text)
    for (let end = folded.length - 1; end > 0; end -= 1) {
      const of = DIGIT.test(folded.slice(end))
        ? undefined
        : known.get(before + folded.slice(0, end))
      if (of !== undefined) return [{ number: text, of }]
    }
    return []
  })
  return found.length === 0 ? null : { count: found.length, shown: found.slice(0, SHOWN_TEXTS) }
}

function notNewOf(read: readonly ReadRow[], columns: readonly PastedColumn[]): NotNew | null {
  const rows = read.filter((row) => lacksRequired(row, columns))
  if (rows.length === 0) return null
  const lacking = columns.filter((column) => rows.some((row) => isLacking(row, column)))
  return { count: rows.length, paths: lacking.map(({ path }) => path) }
}

const emptyPartsOf = (
  read: readonly ReadRow[],
  columns: readonly PastedColumn[],
): readonly string[] =>
  columns.flatMap(({ path, key }) =>
    key?.isOptional === true && read.every(({ cells }) => cells[path]?.kind === 'empty')
      ? [path]
      : [],
  )

export function summaryOf(
  read: readonly ReadRow[],
  pasted: readonly PastedRow[],
  columns: readonly PastedColumn[],
): Summary {
  const textsOf = new Map(pasted.map(({ row, cells }) => [row, cells]))
  const states = { read: 0, partly: 0, not_new: 0, left: 0 }
  const wrong = new Map<string, Wrong>()
  const left = new Map<RowCode, { count: number; readonly firstRow: number }>()
  const ahead: Record<string, number> = {}
  const lookedUp = new Set<string>()
  let [filled, empty] = [0, 0]
  for (const one of read) {
    const { row, code, cells } = one
    states[stateOf(one, columns)] += 1
    if (code !== undefined) {
      const group = left.get(code) ?? { count: 0, firstRow: row }
      group.count += 1
      left.set(code, group)
    }
    for (const { path, at } of columns) {
      const cell = cells[path]
      if (cell?.kind === 'problem') {
        const id = `${path} ${cell.code}`
        const texts = new Map<string, number>()
        const group = wrong.get(id) ?? { path, code: cell.code, firstRow: row, texts }
        const text = visible(textsOf.get(row)?.[at] ?? '')
        group.texts.set(text, (group.texts.get(text) ?? 0) + 1)
        wrong.set(id, group)
      } else if (code === undefined && cell !== undefined) {
        if (cell.kind === 'empty') empty += 1
        else filled += 1
        if (cell.kind === 'lookup') lookedUp.add(path)
        if (cell.kind === 'value' && cell.isAhead === true) ahead[path] = (ahead[path] ?? 0) + 1
      }
    }
  }
  const rowGroups = [...left].map(([code, group]) => ({ kind: 'row' as const, code, ...group }))
  const cellGroups = [...wrong.values()].map(cellGroup)
  return {
    ...{ rows: read.length, states, filled, empty, ahead },
    wrong: cellGroups.reduce((sum, { count }) => sum + count, 0),
    problems: [...rowGroups, ...cellGroups],
    withWrong: read.filter((row) => row.code === undefined && hasWrong(row)).length,
    notNew: notNewOf(read, columns),
    emptyParts: emptyPartsOf(read, columns),
    continued: continuedNumbers(read, columns),
    notLookedUp: columns.flatMap(({ path }) => (lookedUp.has(path) ? [path] : [])),
  }
}
