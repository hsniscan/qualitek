import type { Locale } from '../../messages.ts'
import type { CellRule } from '../write/cell-rule.ts'
import type { SheetAnswers } from '../write/read-cell.ts'
import type { Answers, PercentAnswer } from './answers.ts'
import { isBlankText } from './clipboard.ts'
import { keyParts, type Mapping } from './mapping.ts'
import type { PastedRow, PasteTarget } from './headings.ts'
import { meansNothing } from './sheet-fault.ts'

// One column of the block with the column of the table it goes to.

/** The language of the page and the day of the project. */
export interface PasteContext {
  readonly locale: Locale
  readonly today: string
}

export interface PastedColumn {
  readonly path: string
  /** Which column of the block, counted from 0. */
  readonly at: number
  readonly rule: CellRule
  readonly key: PasteTarget['key']
}

/** How the cells of a column are read; what nobody knows is null, and the cells that depend on it are not read. */
export interface ColumnReading {
  readonly dateOrder: SheetAnswers['dateOrder']
  readonly decimalSign: SheetAnswers['decimalSign']
  readonly percent: PercentAnswer | null
  /** Its cells contradict each other: nobody is asked, and only those that can be read in one way are. */
  readonly isMixed: boolean
}

export const UNREAD: ColumnReading = {
  dateOrder: null,
  decimalSign: null,
  percent: null,
  isMixed: false,
}

/** The columns that go somewhere, the parts of the number first and in their order. A part is never left out. */
export function columnsOf(
  mapping: Mapping,
  targets: readonly PasteTarget[],
  { skipped }: Answers,
): readonly PastedColumn[] {
  const first = keyParts(targets)
  const others = targets.filter(({ key, path }) => key === undefined && !skipped.includes(path))
  return [...first, ...others].flatMap(({ path, rule, key }) => {
    const at = mapping.indexOf(path)
    return at === -1 ? [] : [{ path, at, rule, key }]
  })
}

/** The first cell of each text that says something, in the order they stand. */
export interface FoundText {
  readonly text: string
  readonly row: number
}

export function textsOf(rows: readonly PastedRow[], { at }: PastedColumn): readonly FoundText[] {
  const found = new Map<string, FoundText>()
  for (const { row, cells } of rows) {
    const text = cells[at] ?? ''
    if (!found.has(text)) found.set(text, { text, row })
  }
  return [...found.values()].filter(({ text }) => !isBlankText(text))
}

/** Nothing to write: empty, or a sign the person said means nothing. */
export const isEmptyCell = (text: string, rule: CellRule, { nothing }: Answers): boolean =>
  isBlankText(text) || (nothing === 'empty' && meansNothing(text, rule))
