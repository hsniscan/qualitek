import { useLayoutEffect, useRef, type RefObject } from 'react'

export interface ReturnOptions {
  /** Kept by whoever draws the table anew: the person was in it when it was taken away. */
  readonly wasInRef: RefObject<boolean> | undefined
  readonly gridRef: RefObject<HTMLElement | null>
  /** They are in it again, and on no cell. */
  readonly onBack: () => void
}

/**
 * A table that is read anew, because the rights are others now, is another one: whoever was in it is in it
 * again, but on no cell. Nobody knows whether the one they were in is still open to them, and what they go on
 * typing must not open the first one there is. True while they are being led back.
 */
export function useReturn({ wasInRef, gridRef, onBack }: ReturnOptions): RefObject<boolean> {
  const isLed = useRef(false)
  const back = useRef(onBack)
  useLayoutEffect(() => {
    if (wasInRef === undefined) return undefined
    const grid = gridRef.current
    // Gone to something else meanwhile, they stay there.
    if (wasInRef.current && document.activeElement === document.body) {
      isLed.current = true
      grid?.focus({ preventScroll: true })
      isLed.current = false
      back.current()
    }
    wasInRef.current = false
    return () => {
      wasInRef.current = grid?.contains(document.activeElement) === true
    }
  }, [wasInRef, gridRef])
  return isLed
}
