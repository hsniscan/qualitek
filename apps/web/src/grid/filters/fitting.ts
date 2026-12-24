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

/**
 * How the row stands: 'whole', everything as wide as its words; 'tight', still one row, for the search and
 * the buttons give way as far as they can; 'wrapped', not even so. Then the filters leave the search and
 * what is at the end of the bar their row and take the next one, where the same is asked again.
 */
export type RowLook = 'whole' | 'tight' | 'wrapped'

/** The least width of each, with the space after it (grid-filters.css, `.is-tight`). */
const LEAST = { search: 140, button: 104, clear: 88 }

export interface RowParts {
  readonly hasSearch: boolean
  /** The words on the buttons: the ready filters, those in the row and the one for the others. */
  readonly buttons: readonly string[]
  readonly canClear: boolean
}

export function rowLook({ hasSearch, buttons, canClear }: RowParts, room: RowRoom): RowLook {
  const { width, taken } = room
  if (width === 0) return 'whole'
  const whole = buttons.reduce((sum, text) => sum + buttonWidth(text) + GAP, taken)
  if (whole <= width) return 'whole'
  const least =
    (hasSearch ? LEAST.search : 0) + buttons.length * LEAST.button + (canClear ? LEAST.clear : 0)
  return least - GAP <= width ? 'tight' : 'wrapped'
}
