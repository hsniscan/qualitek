import { useLayoutEffect, useState, type RefObject } from 'react'

// A button at the end of the bar with this class has an icon that can stand for its word. Which of the two is seen says
// the filter bar (`has-short-ends`, grid-filters.css): it is the one that knows whether a filter has to go for the word.
const GIVES_WORD = '.gives-word'

export interface BarRoom {
  /** The width of the whole bar over the table; 0: not laid out yet. */
  readonly bar: number
  /** What the buttons at its end leave of it, with all their words. */
  readonly beside: number
  /** The same with the icon of the one that has one, and without that button. */
  readonly withIcon: number
  readonly without: number
}

const GAP = 8
/** As in components.css. */
const ICON = 20
const NOT_LAID_OUT: BarRoom = { bar: 0, beside: 0, withIcon: 0, without: 0 }

const widthOf = (element: Element | null | undefined): number =>
  element?.getBoundingClientRect().width ?? 0

/** Also of a word that is not seen. */
function lettersOf(word: Element): number {
  const range = document.createRange()
  range.selectNodeContents(word)
  return range.getBoundingClientRect().width
}

/**
 * Of the button that has an icon, how much wider it is than now with its word, than with its icon, and than not there at
 * all. Which of the two is on screen makes no difference to the room that comes of it: the one would call for the other.
 */
function wordOf(ends: Element): {
  readonly missing: number
  readonly saved: number
  readonly own: number
} {
  const button = ends.querySelector(GIVES_WORD)
  const [icon, word] = [button?.querySelector('.icon'), button?.querySelector('span')]
  // Not drawn: it takes nothing.
  if (icon == null || word == null || widthOf(button) === 0) return { missing: 0, saved: 0, own: 0 }
  const saved = Math.max(0, lettersOf(word) - ICON)
  const missing = widthOf(icon) > 0 ? saved : 0
  return { missing, saved, own: widthOf(button) + missing + GAP }
}

/**
 * Measured from what stands around the filters, not from their own box: that one changes with the rows
 * they are put in, and which rows those are is worked out from this.
 */
export function useBarRoom(filtersRef: RefObject<HTMLElement | null>): BarRoom {
  const [room, setRoom] = useState(NOT_LAID_OUT)
  useLayoutEffect(() => {
    const bar = filtersRef.current?.parentElement
    const ends = filtersRef.current?.nextElementSibling
    if (bar === null || bar === undefined) return undefined
    const measure = (): void => {
      const { clientWidth } = bar
      const { missing, saved, own } = ends == null ? { missing: 0, saved: 0, own: 0 } : wordOf(ends)
      const width = widthOf(ends) + missing
      // A tenth is what a sum of widths may be out by.
      const beside = (taken: number): number =>
        Math.max(0, clientWidth - (ends == null ? 0 : Math.ceil(taken - 0.1) + GAP))
      const next: BarRoom = {
        ...{ bar: clientWidth, beside: beside(width) },
        ...{ withIcon: beside(width - saved), without: beside(width - own) },
      }
      const isSame = (last: BarRoom): boolean =>
        last.bar === next.bar &&
        last.beside === next.beside &&
        last.withIcon === next.withIcon &&
        last.without === next.without
      setRoom((last) => (isSame(last) ? last : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(bar)
    if (ends != null) observer.observe(ends)
    return () => {
      observer.disconnect()
    }
  }, [filtersRef])
  return room
}
