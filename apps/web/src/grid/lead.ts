let isLeading = false

/** They are being led into the table: that is no choice of a cell. */
export const isLed = (): boolean => isLeading

/**
 * Puts the focus there, and them on no cell by it: only the person chooses one, and what they go on typing must
 * not open the first there is (decision 0024, section 1).
 */
export function lead(element: HTMLElement | null | undefined): void {
  isLeading = true
  element?.focus({ preventScroll: true })
  isLeading = false
}

/**
 * What lay over the table is gone, and the focus was in it: back to the cell they stand on, or the table where there is
 * none. That is no choice of a cell either.
 */
export function leadBack(scroller: HTMLElement | null): void {
  const grid = scroller?.querySelector<HTMLElement>('[role="grid"]')
  const to = grid?.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]') ?? grid
  // The browser may have put it there while a window was closed, and the table has not heard of that.
  if (to != null && document.activeElement === to) to.blur()
  lead(to)
}

/** In the box of an open cell, or in what belongs to it, a press means what it means in any box. */
export const isInEditor = (target: EventTarget): boolean =>
  target instanceof Element && target.closest('[data-editor], [data-sheet]') !== null

/** As any press beside an open cell: what is in its box is written before they stand on another one. */
export function writeOpen(): void {
  const { activeElement: focused } = document
  if (focused instanceof HTMLElement && isInEditor(focused)) focused.blur()
}
