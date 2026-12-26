import { useCallback, useLayoutEffect, useRef, useState } from 'react'

/** Longer than this the second of two touches is one of its own. */
const TWICE_MS = 700
/**
 * After the box of a field: whoever presses there next has closed it on purpose, and goes on as fast as they can. It is
 * still longer than the two touches of one finger are apart. The same for the buttons under a box that has just opened.
 */
export const AFTER_BOX_MS = 350
/** After something has come to lie over the fields: whoever was about to touch one of those presses nothing in it. */
export const NEW_NOTE_MS = 800

export interface Quiet {
  /** What was under the finger is another thing from now on. */
  readonly begin: (ms?: number) => void
  /** Whoever presses now meant what was there before: nothing is done. */
  readonly isNow: () => boolean
  /** The same for the eye: a press that is not taken is not to look as if it was. */
  readonly isOn: boolean
}

/**
 * Of buttons that have just come to lie where something else was pressed: they take no press for a moment, `first`
 * from when they are drawn. 0: from the start they do.
 */
export function useQuiet(first = TWICE_MS): Quiet {
  const [atFirst] = useState(first)
  const [isOn, setIsOn] = useState(atFirst > 0)
  // What is done is by this and not by what is drawn: the second touch may come before that.
  const now = useRef(atFirst > 0)
  const timer = useRef<number | undefined>(undefined)
  const hold = useCallback((ms: number) => {
    window.clearTimeout(timer.current)
    now.current = true
    timer.current = window.setTimeout(() => {
      now.current = false
      setIsOn(false)
    }, ms)
  }, [])
  const begin = useCallback(
    (ms = TWICE_MS) => {
      setIsOn(true)
      hold(ms)
    },
    [hold],
  )
  // From when they are drawn, and not from before a slow phone has drawn them.
  useLayoutEffect(() => {
    if (atFirst > 0) hold(atFirst)
    return () => {
      window.clearTimeout(timer.current)
    }
  }, [hold, atFirst])
  return { begin, isNow: () => now.current, isOn }
}
