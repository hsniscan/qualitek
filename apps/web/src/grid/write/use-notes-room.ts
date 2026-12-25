import { useLayoutEffect, type RefObject } from 'react'

/**
 * What is said lies over the foot of the fields and pushes none of them: the page gets so much more room at its end
 * that the last field can still be brought in sight. That room is never taken back while the row is there: at the end
 * of the page the fields would slip down with it.
 */
export function useNotesRoom(notes: RefObject<HTMLElement | null>, record: string): void {
  useLayoutEffect(() => {
    const element = notes.current
    const page = element?.closest('dialog')
    if (element === null || page == null) return undefined
    let most = 0
    const measure = (): void => {
      const height = element.offsetHeight
      most = Math.max(most, height)
      page.style.setProperty('--notes-now', `${String(height)}px`)
      page.style.setProperty('--notes-room', `${String(most)}px`)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [notes, record])
}
