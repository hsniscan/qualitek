import type { RowLook } from './fitting.ts'
import type { BarRoom } from './use-bar-room.ts'

// What gives way at the end of the bar for the filters. They are chosen as if neither the button of the deleted records
// nor the one a file is uploaded with were there; the room for the two comes from the word of the first, then from that
// of the columns, then from the search, and at last the filters go to a row of their own. None goes behind "Diğer".

export interface FilterRow {
  /** The places of the filters that stand in it. */
  readonly inRow: readonly number[]
  readonly look: RowLook
}
export interface EndsLook {
  /** The filters are chosen for this width; */
  readonly width: number
  /** and this is what they have. */
  readonly least: number
  /** How many buttons show their icon: none, the deleted records, or the columns as well. */
  readonly icons: number
}

export function endsLook(
  { chosenFor, beside }: Pick<BarRoom, 'chosenFor' | 'beside'>,
  rowOf: (ends: EndsLook) => FilterRow,
  /** What the search needs to stay in the line of the buttons when the filters have left it. */
  searchLeast: number,
): EndsLook {
  const [words, ...shorter] = beside.map((least, icons) => ({ width: chosenFor, least, icons }))
  if (words === undefined) return { width: chosenFor, least: chosenFor, icons: 0 }
  const all = [words, ...shorter]
  const last = shorter.at(-1) ?? words
  const whole = all.find((one) => rowOf(one).look === 'whole')
  if (whole !== undefined) return whole
  if (rowOf(last).look !== 'wrapped') return last
  return all.find(({ least }) => least >= searchLeast) ?? words
}
