/** The second press of a double click comes no later, as Windows has it. */
const SECOND_WITHIN_MS = 500

/**
 * A button that goes away with the panel it is in: whoever presses it twice would press what lies under it the second
 * time, and be in another cell of the table. For a moment there is nothing to press where it was.
 */
export function coverPlaceOf(button: Element): void {
  const { left, top, width, height } = button.getBoundingClientRect()
  const cover = document.createElement('div')
  cover.className = 'history-cover'
  Object.assign(cover.style, {
    ...{ left: `${String(left)}px`, top: `${String(top)}px` },
    ...{ width: `${String(width)}px`, height: `${String(height)}px` },
  })
  // They stay in the cell they were led to.
  cover.addEventListener('mousedown', (event) => {
    event.preventDefault()
  })
  document.body.append(cover)
  window.setTimeout(() => {
    cover.remove()
  }, SECOND_WITHIN_MS)
}
