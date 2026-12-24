import type { Locale } from '../../messages.ts'
import type { CellRule } from '../write/cell-rule.ts'
import type { SheetAnswers } from '../write/read-cell.ts'
import type { EmptyPartAnswer, NothingAnswer, PerColumn, PercentAnswer } from './answers.ts'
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

/** What the cells themselves say of the order of their days: not asked, only told, with the cells that say it. */
export interface ToldOrder {
  readonly order: 'day'
  readonly sample: FoundText
  /** How many cells say it: one alone may be the wrong one. */
  readonly count: number
  /** For an answer that says otherwise. */
  readonly basis: string
}

/** How the cells of a column are read; what nobody knows is null, and the cells that depend on it are not read. */
export interface ColumnReading {
  readonly dateOrder: SheetAnswers['dateOrder']
  readonly decimalSign: SheetAnswers['decimalSign']
  readonly percent: PercentAnswer | null
  /** Its cells contradict each other: nobody is asked, and only those that can be read in one way are. */
  readonly isMixed: boolean
  readonly told: ToldOrder | null
}

/** The answers that hold for the whole block, each given to the very question it asks. */
export interface Choices {
  readonly nothing: NothingAnswer | null
  readonly emptyPart: PerColumn<EmptyPartAnswer>
}

export const UNREAD: ColumnReading = {
  dateOrder: null,
  decimalSign: null,
  percent: null,
  isMixed: false,
  told: null,
}

/** The columns that go somewhere, the parts of the number first and in their order. A part is never left out. */
export function columnsOf(
  mapping: Mapping,
  targets: readonly PasteTarget[],
): readonly PastedColumn[] {
  const first = keyParts(targets)
  const others = targets.filter(({ key }) => key === undefined)
  return [...first, ...others].flatMap(({ path, rule, key }) => {
    const at = mapping.indexOf(path)
    return at === -1 ? [] : [{ path, at, rule, key }]
  })
}

/** The first cell of each text that says something, in the order they stand. */
export interface FoundText {
  readonly text: string
  readonly row: number
  /** How many cells have it. */
  readonly count: number
}

export function textsOf(rows: readonly PastedRow[], { at }: PastedColumn): readonly FoundText[] {
  const found = new Map<string, FoundText>()
  for (const { row, cells } of rows) {
    const text = cells[at] ?? ''
    const before = found.get(text)
    found.set(text, { text, row: before?.row ?? row, count: (before?.count ?? 0) + 1 })
  }
  return [...found.values()].filter(({ text }) => !isBlankText(text))
}

/** Nothing to write: empty, or a sign the person said means nothing. */
export const isEmptyCell = (
  text: string,
  rule: CellRule,
  { nothing }: Pick<Choices, 'nothing'>,
): boolean => isBlankText(text) || (nothing === 'empty' && meansNothing(text, rule))
