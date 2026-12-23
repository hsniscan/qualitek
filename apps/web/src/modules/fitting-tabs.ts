// Which tabs of a module stand in the row and which behind "Diğer" (docs/07, "Gezinme kuralı").

export interface TabSpace {
  /** The width of every tab, in their order. */
  readonly widths: readonly number[]
  /** What the row has. */
  readonly available: number
}

/** Room for the "Diğer" button, in both languages. */
const MORE_WIDTH = 92

/**
 * The places of the tabs that stay in the row: from the left as many as fit, and always the open
 * one. All of them when they fit, or while nothing has been measured.
 */
export function fittingTabs(
  count: number,
  active: number,
  space: TabSpace | null,
): readonly number[] {
  const all = Array.from({ length: count }, (_, index) => index)
  if (space === null || space.widths.length !== count) return all
  const { widths, available } = space
  const widthOf = (index: number): number => widths[index] ?? 0
  if (all.reduce((sum, index) => sum + widthOf(index), 0) <= available) return all
  let left = available - MORE_WIDTH - widthOf(active)
  let full = false
  return all.filter((index) => {
    if (index === active) return true
    if (full || widthOf(index) > left) {
      full = true
      return false
    }
    left -= widthOf(index)
    return true
  })
}
