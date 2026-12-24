import type { CellRule } from '../write/cell-rule.ts'
import { NO_ANSWERS, type Answers } from './answers.ts'
import { readClipboard } from './clipboard.ts'
import { columnsOf, type PasteContext } from './column.ts'
import { doubtsOf, withAnswer, type Doubt, type Doubts } from './doubts.ts'
import { dataRows, type Heading, type PastedRow, type PasteTarget } from './headings.ts'
import type { Mapping } from './mapping.ts'
import { readBlock, type PastedCell, type ReadRow } from './read-block.ts'

// A made-up list of trees for the tests of pasting, and a worksheet that copies as others do. No program code uses it.

export const CONTEXT: PasteContext = { locale: 'tr', today: '2026-12-24' }

type Cells = readonly (readonly string[])[]

/** As a worksheet writes its cells to the clipboard: only one of several lines gets marks around it. */
export const copied = (rows: Cells, lineEnd = '\r\n', last = lineEnd): string =>
  rows
    .map((cells) =>
      cells
        .map((cell) => (/[\n\t]/u.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell))
        .join('\t'),
    )
    .join(lineEnd) + last

export const target = (
  path: string,
  label: string,
  rule: Partial<CellRule> = {},
  more: Partial<Omit<PasteTarget, 'rule' | 'path'>> = {},
): PasteTarget => ({
  path,
  label: { tr: `${label} tr`, en: label },
  name: { tr: `${label} tr`, en: label },
  rule: { type: 'text', required: false, ...rule },
  canWrite: true,
  ...more,
})

const part = (place: number, isOptional = false): Pick<PasteTarget, 'key'> => ({
  key: { place, isOptional },
})

/** A tree is known by its forest, its plot, if it has one, and its number. */
export const FOREST = target('forest', 'Forest', { type: 'link' }, part(0))
export const PLOT = target('plot', 'Plot', { type: 'link' }, part(1, true))
export const TREE = target('tree', 'Tree no', { inKey: true, required: true }, part(2))

export interface Pasted extends Doubts {
  readonly rows: readonly ReadRow[]
}

export function rowsOf(cells: Cells): readonly PastedRow[] {
  const found = dataRows(cells, 0)
  if (found.kind === 'refused') throw new Error(found.code)
  return found.rows
}

export function paste(
  cells: Cells,
  targets: readonly PasteTarget[],
  answers: Answers = NO_ANSWERS,
  context = CONTEXT,
): Pasted {
  const mapping: Mapping = targets.map(({ path }) => path)
  const rows = rowsOf(cells)
  const columns = columnsOf(mapping, targets)
  const doubts = doubtsOf(rows, columns, answers, context)
  return { ...doubts, rows: readBlock(rows, doubts, context) }
}

/** By the kind of the question; where several columns are asked about, by the first of them. */
export type Choices = Partial<Record<Doubt['kind'], string | Readonly<Record<string, string>>>>

const ASKED = ['nothing', 'empty_part', 'decimal_sign', 'percent', 'date_order'] as const

/** What somebody says who sees this part of the worksheet, one question after the other. */
export const answersTo = (
  cells: Cells,
  targets: readonly PasteTarget[],
  choices: Choices,
  before = NO_ANSWERS,
): Answers =>
  ASKED.reduce((answers, kind) => {
    const choice = choices[kind]
    if (choice === undefined) return answers
    return paste(cells, targets, answers)
      .doubts.filter((doubt) => doubt.kind === kind)
      .reduce((all, doubt) => {
        const one = typeof choice === 'string' ? choice : choice[doubt.columns[0] ?? '']
        return one === undefined ? all : withAnswer(all, doubt, one as never)
      }, answers)
  }, before)

export const headings = (names: readonly string[], above = ''): readonly Heading[] =>
  names.map((name) => ({ name, above }))

/** The value, `!code`, `?text` of what is looked up, or null for a cell that is not written. */
export function said(cell: PastedCell | undefined): unknown {
  if (cell === undefined || cell.kind === 'empty') return null
  if (cell.kind === 'value') return cell.value
  return cell.kind === 'lookup' ? `?${cell.text}` : `!${cell.code}`
}

/** One column by itself: what is asked of it, and its cells after `choices` were given in their order. */
export function column(
  texts: readonly string[],
  rule: Partial<CellRule>,
  ...choices: readonly string[]
): {
  readonly doubts: readonly Doubt[]
  readonly cells: readonly unknown[]
  readonly read: Pasted
} {
  const targets = [target('one', 'One', rule)]
  const cells = texts.map((text) => [text])
  let answers = NO_ANSWERS
  for (const choice of choices) {
    const open = paste(cells, targets, answers).doubts.find(({ chosen }) => chosen === null)
    if (open === undefined) throw new Error(`nothing is asked that "${choice}" would answer`)
    answers = withAnswer(answers, open, choice as never)
  }
  const read = paste(cells, targets, answers)
  return { doubts: read.doubts, cells: read.rows.map((row) => said(row.cells.one)), read }
}

export function blockOf(text: string): Cells | string {
  const read = readClipboard(text)
  if (read.kind === 'one') return [[read.text]]
  return read.kind === 'block' ? read.rows : read.code
}

/** The same numbers in the same order every time. */
export function randomOf(seed: number): (below: number) => number {
  let state = seed >>> 0
  return (below) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    return Math.floor((state / 2 ** 32) * below)
  }
}
