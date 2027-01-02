import { useLayoutEffect, useState, type RefObject } from 'react'

// Two buttons at the end of the bar have an icon that can stand for their word, in the order they give it up. Which of
// the two is seen says the filter bar (`has-short-ends`, `has-shortest-ends`, grid-filters.css): it is the one that knows
// whether there is room. No filter goes for the buttons that always keep their word, either.
const GIVE_WORD = ['.gives-word', '.gives-word-next'] as const
const KEEPS_WORD = '.keeps-word'

export interface BarRoom {
  /** The width of the whole bar over the table; 0: not laid out yet. */
  readonly bar: number
  /** What the filters are chosen for: as if the first button with an icon and those that keep their word were not there. */
  readonly chosenFor: number
  /** What the buttons at its end leave of it: with all their words, with the first icon, with both. */
  readonly beside: readonly number[]
}

const GAP = 8
/** As in components.css; the button of an icon has less room around it (grid-filters.css), 3 on each side. */
const ICON = 20 - 2 * 3
const NOT_LAID_OUT: BarRoom = { bar: 0, chosenFor: 0, beside: [0, 0, 0] }

const widthOf = (element: Element | null | undefined): number =>
  element?.getBoundingClientRect().width ?? 0

/** Also of a word that is not seen. */
function lettersOf(word: Element): number {
  const range = document.createRange()
  range.selectNodeContents(word)
  return range.getBoundingClientRect().width
}

/**
 * Of a button that has an icon, how much wider it is than now with its word, than with its icon, and than not there at
 * all. Which of the two is on screen makes no difference to the room that comes of it: the one would call for the other.
 */
function wordOf(button: Element | null): {
  readonly missing: number
  readonly saved: number
  readonly own: number
} {
  const [icon, word] = [button?.querySelector('.icon'), button?.querySelector('span')]
  // Not drawn: it takes nothing.
  if (icon == null || word == null || widthOf(button) === 0) return { missing: 0, saved: 0, own: 0 }
  const saved = Math.max(0, lettersOf(word) - ICON)
  const missing = widthOf(icon) > 0 ? saved : 0
  return { missing, saved, own: widthOf(button) + missing + GAP }
}

function roomOf(bar: Element, ends: Element | null | undefined): BarRoom {
  const { clientWidth } = bar
  if (ends == null) {
    return {
      bar: clientWidth,
      chosenFor: clientWidth,
      beside: [clientWidth, clientWidth, clientWidth],
    }
  }
  const [first, next] = GIVE_WORD.map((name) => wordOf(ends.querySelector(name)))
  const [saved, after] = [first?.saved ?? 0, next?.saved ?? 0]
  const width = widthOf(ends) + (first?.missing ?? 0) + (next?.missing ?? 0)
  const kept = [...ends.querySelectorAll(KEEPS_WORD)]
    .map(widthOf)
    .reduce((sum, width) => sum + (width === 0 ? 0 : width + GAP), 0)
  // A tenth is what a sum of widths may be out by; 0 would say that nothing is laid out.
  const beside = (taken: number): number =>
    Math.max(clientWidth === 0 ? 0 : 1, clientWidth - Math.ceil(taken - 0.1) - GAP)
  return {
    bar: clientWidth,
    chosenFor: beside(width - (first?.own ?? 0) - kept),
    beside: [beside(width), beside(width - saved), beside(width - saved - after)],
  }
}

const isSame = (a: BarRoom, b: BarRoom): boolean =>
  a.bar === b.bar &&
  a.chosenFor === b.chosenFor &&
  a.beside.every((width, at) => width === b.beside[at])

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
      const next = roomOf(bar, ends)
      setRoom((last) => (isSame(last, next) ? last : next))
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
