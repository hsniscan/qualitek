import type { RowLook } from './fitting.ts'
import type { BarRoom } from './use-bar-room.ts'

// What gives way at the end of the bar for the filters. They are chosen as if neither the button of the deleted records
// nor those of the files were there; the room for them comes from the word of the one a file is made with, then of the
// deleted records, then of the columns, then from the search, then
// from what stands around the words of all of them, and at last the filters go to a row of their own. None goes behind "Diğer".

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
  /** How many buttons show their icon: none, the file that is made, the deleted records as well, or the columns too. */
  readonly icons: number
  /** And all of them stand closer together. */
  readonly isClose?: true
}

export function endsLook(
  { chosenFor, beside, closest }: Pick<BarRoom, 'chosenFor' | 'beside' | 'closest'>,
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
  const close = { ...last, least: closest, isClose: true as const }
  if (rowOf(close).look !== 'wrapped') return close
  return all.find(({ least }) => least >= searchLeast) ?? words
}
