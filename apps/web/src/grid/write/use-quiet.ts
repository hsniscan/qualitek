import { useCallback, useLayoutEffect, useRef } from 'react'

/** Longer than this the second of two touches is one of its own. */
const TWICE_MS = 700

export interface Quiet {
  /** What was under the finger is another thing from now on. */
  readonly begin: () => void
  /** Whoever presses now meant what was there before: nothing is done. */
  readonly isNow: () => boolean
}

/** Of buttons that have just come to lie where something else was pressed: they take no press for a moment. */
export function useQuiet(): Quiet {
  const until = useRef(0)
  const begin = useCallback(() => {
    until.current = performance.now() + TWICE_MS
  }, [])
  // From when they are drawn, and not from before a slow phone has drawn them.
  useLayoutEffect(begin, [begin])
  return { begin, isNow: () => performance.now() < until.current }
}
