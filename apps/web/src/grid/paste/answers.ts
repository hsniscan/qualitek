import type { DateOrder } from '../write/read-day.ts'
import type { DecimalSign } from '../write/read-number.ts'

// What the person said of the worksheet, once for a whole paste (decision 0027, sections 3 and 6). Each answer keeps
// what it was asked about: the next part of the same worksheet, and the same part after another answer, may show the
// same column in another light, and then it is asked anew. Whoever reads an answer goes through `doubtsOf`.

/** `share`: 0,25 is 25 %. `written`: it is 0,25 %. */
export type PercentAnswer = 'share' | 'written'
/** `above`: the cell is merged with the one above it. `none`: these records have no such part. */
export type EmptyPartAnswer = 'above' | 'none' | 'leave_rows'
/** Of "-" and "N/A": the cell is empty, or that is its text. */
export type NothingAnswer = 'empty' | 'written'

export type PerColumn<T> = Readonly<Record<string, T>>

export interface Answered<T extends string> {
  readonly choice: T
  /** The question it was given to: its choices, and all that the cells said for and against them. */
  readonly basis: string
}

export interface NothingAnswered {
  readonly choice: NothingAnswer
  /** The signs and the columns the person saw; it says nothing of any other. */
  readonly words: readonly string[]
  readonly columns: readonly string[]
}

export interface Answers {
  readonly dateOrder: PerColumn<Answered<DateOrder>>
  readonly decimalSign: PerColumn<Answered<DecimalSign>>
  readonly percent: PerColumn<Answered<PercentAnswer>>
  readonly emptyPart: PerColumn<Answered<EmptyPartAnswer>>
  readonly nothing: NothingAnswered | null
  /** Columns that are not written after all, with the question that was answered so. */
  readonly skipped: PerColumn<string>
}

export const NO_ANSWERS: Answers = {
  dateOrder: {},
  decimalSign: {},
  percent: {},
  emptyPart: {},
  nothing: null,
  skipped: {},
}

const without = <T>(all: PerColumn<T>, paths: ReadonlySet<string>): PerColumn<T> =>
  Object.fromEntries(Object.entries(all).filter(([path]) => !paths.has(path)))

/** Another column of the worksheet goes there now: what was said of the one before says nothing of it. */
export function withoutColumns(answers: Answers, paths: ReadonlySet<string>): Answers {
  const { dateOrder, decimalSign, percent, emptyPart, nothing, skipped } = answers
  const all = [dateOrder, decimalSign, percent, emptyPart, skipped]
  const hasAny =
    all.some((one) => Object.keys(one).some((path) => paths.has(path))) ||
    nothing?.columns.some((path) => paths.has(path)) === true
  if (!hasAny) return answers
  return {
    dateOrder: without(dateOrder, paths),
    decimalSign: without(decimalSign, paths),
    percent: without(percent, paths),
    emptyPart: without(emptyPart, paths),
    skipped: without(skipped, paths),
    nothing:
      nothing === null
        ? null
        : { ...nothing, columns: nothing.columns.filter((path) => !paths.has(path)) },
  }
}

/** The answer, if it was given to this very question; null: this one is open. */
export const answerTo = <T extends string>(
  given: Answered<T> | undefined,
  basis: string,
): T | null => (given?.basis === basis ? given.choice : null)
