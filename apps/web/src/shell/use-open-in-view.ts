import { useLayoutEffect, type RefObject } from 'react'

/**
 * Keeps the open module in sight where the modules are more than the window has room for, as after a
 * reload or the back button. Only the list itself moves, never the page.
 */
export function useOpenInView(
  listRef: RefObject<HTMLElement | null>,
  openModule: string | null,
): void {
  useLayoutEffect(() => {
    const list = listRef.current
    const item = list?.querySelector('[aria-current]')
    if (openModule === null || list === null || item === null || item === undefined) return
    const [place, seen] = [item.getBoundingClientRect(), list.getBoundingClientRect()]
    if (place.top < seen.top) list.scrollTop -= seen.top - place.top
    else if (place.bottom > seen.bottom) list.scrollTop += place.bottom - seen.bottom
  }, [listRef, openModule])
}
