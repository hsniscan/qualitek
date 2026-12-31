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
/** Letters of what a filter is set to that are left of it at the least, with the three dots. */
const VALUE = { tight: 5, tightest: 3 }
/** How narrow a filter that is set may get: `name`, up to its value, is not cut (`text` is all of it). */
export const leastWidth = (
  name: string,
  text: string,
  look: keyof typeof VALUE = 'tight',
): number => Math.min(buttonWidth(text), buttonWidth(name + '1'.repeat(VALUE[look])))
/** How narrow the search may get: what it is called, which stands in it while it is empty, is not cut. */
export const searchLeast = (name: string): number => Math.ceil(name.length * 7.4 + 22)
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
 * what the filters are set to give way as far as they can; 'tightest', the same with an icon for "Temizle" and less of
 * what they are set to; 'wrapped', not even so, or no filter would
 * stand in it. Then the filters leave the search and what is at the end of the bar their row and take the
 * next one, where the same is asked again. The name on a button is never cut.
 */
export type RowLook = 'whole' | 'tight' | 'tightest' | 'wrapped'

/** The least width of "Temizle" and of its icon, with the space after it. */
const CLEAR = { tight: 88, tightest: 48 }

export interface RowButton {
  readonly text: string
  /** How narrow it may get, */
  readonly least: number
  /** and in the 'tightest' row, if that is less. */
  readonly tightest?: number
}

export interface RowParts {
  /** How narrow the search may get; 0: there is none. */
  readonly search: number
  /** The ready filters, those in the row and the one for the others. */
  readonly buttons: readonly RowButton[]
  /** There are filters, and none of them would stand in the row. */
  readonly hasNone: boolean
  readonly canClear: boolean
}

export function rowLook(parts: RowParts, { width, taken }: RowRoom): RowLook {
  const { search, buttons, hasNone, canClear } = parts
  if (width === 0) return 'whole'
  if (hasNone) return 'wrapped'
  const whole = buttons.reduce((sum, { text }) => sum + buttonWidth(text) + GAP, taken)
  if (whole <= width) return 'whole'
  const fits = (look: 'tight' | 'tightest'): boolean => {
    const fixed = (search === 0 ? 0 : search + GAP) + (canClear ? CLEAR[look] : 0)
    const least = (one: RowButton): number =>
      look === 'tight' ? one.least : (one.tightest ?? one.least)
    return buttons.reduce((sum, one) => sum + least(one) + GAP, fixed) - GAP <= width
  }
  return fits('tight') ? 'tight' : fits('tightest') ? 'tightest' : 'wrapped'
}
