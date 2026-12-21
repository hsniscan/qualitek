import { useEffect, useRef, type ReactElement, type ReactNode } from 'react'

// After moving to another page inside the app, focus goes to the new page's h1, so a screen
// reader starts there and keyboard users do not start over from the top (WCAG 2.4.3). App asks
// for it when the page changes; the next h1 to appear takes it, also when it appears only after
// loading. Never on the first page load, and never away from a form field someone is in.

let focusPending = false

/** The page changed: the next heading to appear takes focus. */
export function requestHeadingFocus(): void {
  focusPending = true
}

/** First load, or a new App: nothing to move focus for. */
export function cancelHeadingFocus(): void {
  focusPending = false
}

const FORM_FIELD = 'input, select, textarea'

export function PageHeading({ children }: { readonly children: ReactNode }): ReactElement {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!focusPending) return
    focusPending = false
    const active = document.activeElement
    if (active instanceof HTMLElement && active.matches(FORM_FIELD)) return
    ref.current?.focus()
  }, [])
  return (
    <h1 ref={ref} tabIndex={-1}>
      {children}
    </h1>
  )
}
