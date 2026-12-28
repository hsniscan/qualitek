import { useLayoutEffect, useRef, type FocusEvent, type RefObject } from 'react'

export interface KeptFocus {
  readonly onFocus: () => void
  readonly onBlur: (event: FocusEvent) => void
}

/** A button may go with what it has done ("Show the rest"): whoever pressed it stays in the box it was in. */
export function useKeptFocus(box: RefObject<HTMLElement | null>): KeptFocus {
  const isIn = useRef(false)
  useLayoutEffect(() => {
    if (isIn.current && document.activeElement === document.body)
      box.current?.focus({ preventScroll: true })
  })
  return {
    onFocus: () => {
      isIn.current = true
    },
    // Not told of one that is taken away, which is what this is for.
    onBlur: ({ currentTarget, relatedTarget }) => {
      isIn.current = relatedTarget instanceof Node && currentTarget.contains(relatedTarget)
    },
  }
}
