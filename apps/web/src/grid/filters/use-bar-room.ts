import { useLayoutEffect, useState, type RefObject } from 'react'

// Three buttons at the end of the bar have an icon that can stand for their word, in the order they give it up. Which of
// the two is seen says the filter bar (`has-short-ends` and so on, grid-filters.css): it is the one that knows whether
// there is room. No filter goes for the first two, nor for the buttons that always keep their word.
const GIVE_WORD = ['.gives-word-first', '.gives-word', '.gives-word-next'] as const
const KEEPS_WORD = '.keeps-word'

export interface BarRoom {
  /** The width of the whole bar over the table; 0: not laid out yet. */
  readonly bar: number
  /** What the filters are chosen for: as if only the last button with an icon were there, and none that keeps its word. */
  readonly chosenFor: number
  /** What the buttons at its end leave of it: with all their words, with the first icon, and so on. */
  readonly beside: readonly number[]
  /** With every icon, and the buttons closer together and narrower (`has-close-ends`). */
  readonly closest: number
}

const GAP = 8
/** As in components.css; the button of an icon has less room around it (grid-filters.css), 3 on each side. */
const ICON = 20 - 2 * 3
const NOT_LAID_OUT: BarRoom = { bar: 0, chosenFor: 0, beside: [0, 0, 0, 0], closest: 0 }
/** What each kind of button, and each gap, is less where they stand close (grid-filters.css). */
const CLOSER = { icon: 6, word: 8, primary: 16, gap: 4 }
const CLOSE = 'has-close-ends'
const BUTTONS = ['.grid-ends', '.grid-columns', '.grid-actions']
  .flatMap((box) => [`${box} > .button-secondary`, `${box} > .button-primary`])
  .join(', ')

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

const closerBy = (button: Element | null): number => {
  if (button?.classList.contains('button-primary') === true) return CLOSER.primary
  return widthOf(button?.querySelector('.icon')) > 0 ? CLOSER.icon : CLOSER.word
}

/** They do not stand close now (`measured`). */
function roomOf(bar: Element, ends: Element | null | undefined): BarRoom {
  const { clientWidth } = bar
  if (ends == null) {
    return {
      bar: clientWidth,
      chosenFor: clientWidth,
      beside: NOT_LAID_OUT.beside.map(() => clientWidth),
      closest: clientWidth,
    }
  }
  const words = GIVE_WORD.map((name) => wordOf(ends.querySelector(name)))
  const sumOf = (all: typeof words, what: 'missing' | 'saved' | 'own'): number =>
    all.reduce((sum, one) => sum + one[what], 0)
  const drawn = [...ends.querySelectorAll(BUTTONS)].filter((one) => widthOf(one) > 0)
  const gaps = Math.max(0, drawn.length - 1) * CLOSER.gap
  const width = widthOf(ends) + sumOf(words, 'missing')
  // With every icon, whichever is seen now.
  const closer = drawn.reduce((sum, one) => {
    const hasIcon = GIVE_WORD.some((name) => one.matches(name))
    return sum + (hasIcon ? CLOSER.icon : closerBy(one))
  }, gaps)
  const kept = [...ends.querySelectorAll(KEEPS_WORD)]
    .filter((one) => widthOf(one) > 0)
    .reduce((sum, one) => sum + widthOf(one) + GAP, 0)
  // A tenth is what a sum of widths may be out by; 0 would say that nothing is laid out.
  const beside = (taken: number): number =>
    Math.max(clientWidth === 0 ? 0 : 1, clientWidth - Math.ceil(taken - 0.1) - GAP)
  return {
    bar: clientWidth,
    chosenFor: beside(width - sumOf(words.slice(0, -1), 'own') - kept),
    closest: beside(width - sumOf(words, 'saved') - closer),
    beside: [0, 1, 2, 3].map((icons) => beside(width - sumOf(words.slice(0, icons), 'saved'))),
  }
}

/**
 * However the buttons stand now, the same has to come of it, or the one look would call for the other without an end. So
 * they are always measured in one line and not close: in a narrow bar they go over to a second line, and the box of them
 * is then no wider than the bar. Nothing is drawn in between.
 */
function measured(
  filters: Element | null,
  bar: Element,
  ends: Element | null | undefined,
): BarRoom {
  const isClose = filters?.classList.contains(CLOSE) === true
  const style = ends instanceof HTMLElement ? ends.style : null
  if (isClose) filters.classList.remove(CLOSE)
  if (style !== null) [style.width, style.maxWidth, style.flexShrink] = ['max-content', 'none', '0']
  const room = roomOf(bar, ends)
  if (style !== null) [style.width, style.maxWidth, style.flexShrink] = ['', '', '']
  if (isClose) filters.classList.add(CLOSE)
  return room
}

const isSame = (a: BarRoom, b: BarRoom): boolean =>
  a.bar === b.bar &&
  a.chosenFor === b.chosenFor &&
  a.closest === b.closest &&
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
      const next = measured(filtersRef.current, bar, ends)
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
