import { useEffect, useRef, type FocusEvent } from 'react'

export interface FocusKept {
  readonly onFocus: (event: FocusEvent) => void
  readonly onBlur: () => void
}

/**
 * For a list that is read again without a sign: when the row with the focus is no longer in it, the
 * focus goes to the heading of the page, not to the top of the document. React tells of no blur
 * while it takes an element away, so what was left by the person is not taken for lost. `shown`: what
 * the list was drawn from. The handlers belong on an element around the list.
 */
export function useFocusKept(shown: unknown): FocusKept {
  const last = useRef<Element | null>(null)
  useEffect(() => {
    if (last.current === null || last.current.isConnected) return
    last.current = null
    if (document.activeElement !== document.body) return
    document.querySelector<HTMLElement>('main h1')?.focus()
  }, [shown])
  return {
    onFocus: (event) => {
      last.current = event.target
    },
    onBlur: () => {
      last.current = null
    },
  }
}
