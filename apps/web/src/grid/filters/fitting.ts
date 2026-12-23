// Which filters stand in the row over the table and which behind "Diğer süzgeçler" (docs/07).

export interface RowRoom {
  /** What the row has; 0: not laid out yet. */
  readonly width: number
  /** What stands in it before the filters. */
  readonly taken: number
}

const GAP = 8
/** A button of so many letters, in either language: the exact width is not worth a second drawing. */
const LETTER = 7.5
const AROUND = 48
export const buttonWidth = (text: string): number => Math.min(280, text.length * LETTER + AROUND)
/** Room for the button of the others. */
const MORE = 150

/**
 * The places of those that stand in the row: every one that is set to something or open, and of the
 * others as many as fit, from the left.
 */
export function fittingFilters(
  filters: readonly { readonly text: string; readonly stays: boolean }[],
  { width, taken }: RowRoom,
): readonly number[] {
  const all = filters.map((_, at) => at)
  const widths = filters.map(({ text }) => buttonWidth(text) + GAP)
  const sum = (places: readonly number[]): number =>
    places.reduce((total, at) => total + (widths[at] ?? 0), 0)
  if (width === 0 || taken + sum(all) <= width) return all
  const staying = all.filter((at) => filters[at]?.stays === true)
  const start = { left: width - taken - MORE - sum(staying), places: staying, isFull: false }
  const { places } = all
    .filter((at) => !staying.includes(at))
    .reduce((row, at) => {
      const left = row.left - (widths[at] ?? 0)
      if (row.isFull || left < 0) return { ...row, isFull: true }
      return { ...row, left, places: [...row.places, at] }
    }, start)
  return places.toSorted((a, b) => a - b)
}
