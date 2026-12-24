import type { DateOrder } from '../write/read-day.ts'
import type { DecimalSign } from '../write/read-number.ts'

// What the person said of the worksheet, once for a whole paste (decision 0027, sections 3 and 6). Kept per column of
// the table, not per question: the next part of the same worksheet may ask otherwise.

/** `share`: 0,25 is 25 %. `written`: it is 0,25 %. */
export type PercentAnswer = 'share' | 'written'
/** `above`: the cell is merged with the one above it. `none`: these records have no such part. */
export type EmptyPartAnswer = 'above' | 'none' | 'leave_rows'
/** Of "-" and "N/A": the cell is empty, or that is its text. */
export type NothingAnswer = 'empty' | 'written'

type PerColumn<T> = Readonly<Record<string, T>>

export interface Answers {
  readonly dateOrder: PerColumn<DateOrder>
  readonly decimalSign: PerColumn<DecimalSign>
  readonly percent: PerColumn<PercentAnswer>
  readonly emptyPart: PerColumn<EmptyPartAnswer>
  readonly nothing: NothingAnswer | null
  /** Columns that are not written after all. */
  readonly skipped: readonly string[]
}

export const NO_ANSWERS: Answers = {
  dateOrder: {},
  decimalSign: {},
  percent: {},
  emptyPart: {},
  nothing: null,
  skipped: [],
}
