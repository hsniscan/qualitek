import { foldKey } from '@qualitek/engine/records'
import { visible } from '../write/read-cell.ts'
import type { CellCode } from '../write/cell-rule.ts'
import type { PastedColumn } from './column.ts'
import type { PastedRow } from './headings.ts'
import type { PasteCode, PastedCell, ReadRow, RowCode } from './read-block.ts'

// What the preview counts (decision 0027, section 8). Whether a record is new or there already is not known here:
// nobody has asked the server.

/** `left`: nothing of the row can be written; `partly`: some of its cells cannot. */
export type RowState = 'read' | 'partly' | 'left'

export const stateOf = ({ code, cells }: ReadRow): RowState => {
  if (code !== undefined) return 'left'
  return Object.values(cells).some(({ kind }) => kind === 'problem') ? 'partly' : 'read'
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
  /** One of them, and the number it goes on from. */
  readonly number: string
  readonly of: string
}

export interface Summary {
  readonly rows: number
  readonly states: Readonly<Record<RowState, number>>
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
 * Rows whose number is that of another row with something after it that begins with no digit: W04R1 beside W04. They
 * are written as records of their own and counted as such (decision 0027, section 3); the person is told how many.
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
    .map(({ cells }) => ({
      before: JSON.stringify(parts.slice(0, -1).map(({ path }) => foldKey(textIn(cells[path])))),
      text: textIn(cells[last.path]),
    }))
  const known = new Map(numbers.map(({ before, text }) => [before + foldKey(text), text]))
  const found = numbers.flatMap(({ before, text }) => {
    const folded = foldKey(text)
    for (let end = folded.length - 1; end > 0; end -= 1) {
      const of = DIGIT.test(folded.slice(end))
        ? undefined
        : known.get(before + folded.slice(0, end))
      if (of !== undefined) return [{ number: text, of }]
    }
    return []
  })
  const [first] = found
  return first === undefined ? null : { ...first, count: found.length }
}

export function summaryOf(
  read: readonly ReadRow[],
  pasted: readonly PastedRow[],
  columns: readonly PastedColumn[],
): Summary {
  const textsOf = new Map(pasted.map(({ row, cells }) => [row, cells]))
  const states = { read: 0, partly: 0, left: 0 }
  const wrong = new Map<string, Wrong>()
  const left = new Map<RowCode, { count: number; readonly firstRow: number }>()
  const ahead: Record<string, number> = {}
  const lookedUp = new Set<string>()
  let [filled, empty] = [0, 0]
  for (const one of read) {
    const { row, code, cells } = one
    states[stateOf(one)] += 1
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
    continued: continuedNumbers(read, columns),
    notLookedUp: columns.flatMap(({ path }) => (lookedUp.has(path) ? [path] : [])),
  }
}
