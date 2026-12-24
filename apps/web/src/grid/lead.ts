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

/** In the box of an open cell, or in what belongs to it, a press means what it means in any box. */
export const isInEditor = (target: EventTarget): boolean =>
  target instanceof Element && target.closest('[data-editor], [data-sheet]') !== null

/** As any press beside an open cell: what is in its box is written before they stand on another one. */
export function writeOpen(): void {
  const { activeElement: focused } = document
  if (focused instanceof HTMLElement && isInEditor(focused)) focused.blur()
}
