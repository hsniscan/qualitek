import type { RowLook } from './fitting.ts'
import type { BarRoom } from './use-bar-room.ts'

// Whether the button at the end of the bar shows its word or its icon: the word is not worth a filter. Beside the icon
// there are as many of them as if the button were not there, and the search is narrower for it.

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
  readonly isShort: boolean
}

const losesFilter = (row: FilterRow, wider: FilterRow): boolean =>
  wider.look !== 'wrapped' && (row.look === 'wrapped' || row.inRow.length < wider.inRow.length)

export function endsLook(
  { beside, withIcon, without }: Omit<BarRoom, 'bar'>,
  rowOf: (ends: EndsLook) => FilterRow,
): EndsLook {
  const word: EndsLook = { width: beside, least: beside, isShort: false }
  if (withIcon <= beside) return word
  const now = rowOf(word)
  if (!losesFilter(now, rowOf({ ...word, width: without, least: without }))) return word
  const icons = [without, withIcon].map((width) => ({ width, least: withIcon, isShort: true }))
  return icons.find((icon) => losesFilter(now, rowOf(icon))) ?? word
}
