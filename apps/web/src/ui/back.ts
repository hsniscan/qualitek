import { useEffect } from 'react'
import { holdBack } from '../routing/routing.ts'

/**
 * The back button of a phone closes what lies over the page, the uppermost first. Where the browser says so to the
 * window itself (`cancel`) there is nothing to do; where it goes back in the history instead, the step is taken back and
 * the window is told the same.
 */
function closeUppermost(): void {
  // One that was opened from another lies in it, or behind it on the page.
  const open = [...document.querySelectorAll('dialog[open]')].at(-1)
  open?.dispatchEvent(new Event('cancel', { cancelable: true }))
}

/** For as long as this is on the page a step back leaves it there. */
export function useBackClosesIt(): void {
  useEffect(() => holdBack(closeUppermost), [])
}
