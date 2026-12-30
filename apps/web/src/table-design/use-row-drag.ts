import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as Pressed,
} from 'react'

// Dragging a row of a list to another place in it, by its grip and nothing else, so that a finger anywhere else scrolls the
// list (decision 0031, 6b-6, Adım 3). The list stays as it is until the row is let go of: a line shows where it goes. Of
// several lists that have a name (`LIST`) it goes from one into another (decision 0032, 7c, Parça D).

/** On the item of a list, for `useRowDrag` and for whoever looks for it. */
export const ROW = 'data-row'
/** On a list with others beside it: what it is known by. What is in it and is no row, such as its heading, is left out. */
export const LIST = 'data-list'
/** On a row of such a list that is only dragged within it. */
export const STAYS = 'data-stays'
/** So near the edge of what is scrolled it moves on by itself, the faster the nearer. */
const EDGE = 56
const FASTEST = 18

export interface RowDrag {
  readonly row: string
  /** The list it goes to if it is let go of now; null: there is but one. */
  readonly list: string | null
  /** How many of the others there stand before it then. */
  readonly at: number
}

const rowsIn = (list: Element): readonly Element[] =>
  [...list.children].filter((one) => one.hasAttribute(ROW))

/** `onDrop`: at another place than it had. */
export function useRowDrag(onDrop: (row: string, at: number, list: string | null) => void): {
  readonly drag: RowDrag | null
  readonly onGrip: (event: Pressed<HTMLElement>) => void
} {
  const [drag, setDrag] = useState<RowDrag | null>(null)
  const latest = useRef(onDrop)
  useLayoutEffect(() => {
    latest.current = onDrop
  })
  const letGo = useRef<(() => void) | null>(null)
  useEffect(() => () => letGo.current?.(), [])

  const onGrip = useCallback((event: Pressed<HTMLElement>): void => {
    const grip = event.currentTarget
    const item = grip.closest<HTMLElement>(`[${ROW}]`)
    const own = item?.parentElement
    if (event.button !== 0 || letGo.current !== null || item == null || own == null) return
    const row = item.getAttribute(ROW) ?? ''
    const { pointerId, clientY: startY } = event
    const scroller = own.closest('.filter-panel-body')
    const startTop = scroller?.scrollTop ?? 0
    /** As far as it can be scrolled now: what is dragged past the end makes the page longer, which would go on for ever. */
    const most = scroller === null ? 0 : scroller.scrollHeight - scroller.clientHeight
    // Missing where nothing is laid out.
    if (typeof grip.setPointerCapture === 'function') grip.setPointerCapture(pointerId)
    let y = startY
    let frame = 0
    /** Where it stands: the lists may have been drawn anew since. */
    const placeNow = (): Omit<RowDrag, 'row'> => {
      const list = item.parentElement ?? own
      return { list: list.getAttribute(LIST), at: rowsIn(list).indexOf(item) }
    }
    const isAt = (one: Omit<RowDrag, 'row'>): boolean =>
      one.list === shown.list && one.at === shown.at
    /** The one the pointer is in, or the nearest above it: from its heading on it is that list. */
    const listUnder = (): Element => {
      const home = item.parentElement ?? own
      if (!home.hasAttribute(LIST) || item.hasAttribute(STAYS)) return home
      const all = [...(scroller ?? document).querySelectorAll(`[${LIST}]`)]
      return all.findLast((one) => one.getBoundingClientRect().top <= y) ?? all[0] ?? home
    }
    let shown: RowDrag = { row, ...placeNow() }
    setDrag(shown)

    const look = (): void => {
      const gone = (scroller?.scrollTop ?? 0) - startTop
      item.style.setProperty('--dragged', `${String(y - startY + gone)}px`)
      const list = listUnder()
      const at = rowsIn(list).filter((one) => {
        const { top, bottom } = one.getBoundingClientRect()
        return one !== item && (top + bottom) / 2 < y
      }).length
      const next = { list: list.getAttribute(LIST), at }
      if (isAt(next)) return
      shown = { row, ...next }
      setDrag(shown)
    }
    const roll = (): void => {
      frame = 0
      if (scroller === null) return
      const { top, bottom } = scroller.getBoundingClientRect()
      const over = y < top + EDGE ? y - top - EDGE : Math.max(0, y - bottom + EDGE)
      const before = scroller.scrollTop
      const step = Math.min(1, Math.abs(over) / EDGE) * FASTEST
      scroller.scrollTop = Math.min(most, before + Math.sign(over) * Math.ceil(step))
      if (scroller.scrollTop === before) return
      look()
      frame = requestAnimationFrame(roll)
    }
    const onMove = (moved: PointerEvent): void => {
      if (moved.pointerId !== pointerId) return
      y = moved.clientY
      look()
      if (frame === 0) frame = requestAnimationFrame(roll)
    }
    const end = (isDropped: boolean): void => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.removeEventListener('pointercancel', onCancel)
      document.removeEventListener('keydown', onKey, true)
      scroller?.removeEventListener('scroll', look)
      cancelAnimationFrame(frame)
      item.style.removeProperty('--dragged')
      letGo.current = null
      setDrag(null)
      // The list may be another one by now: it goes to where the line was.
      if (isDropped && item.isConnected && !isAt(placeNow()))
        latest.current(row, shown.at, shown.list)
    }
    const onUp = (up: PointerEvent): void => {
      if (up.pointerId !== pointerId) return
      y = up.clientY
      look()
      end(true)
    }
    const onCancel = (cancelled: PointerEvent): void => {
      if (cancelled.pointerId === pointerId) end(false)
    }
    // Taken here, Escape lets go of the row and does not close the panel as well.
    const onKey = (pressed: KeyboardEvent): void => {
      if (pressed.key !== 'Escape') return
      pressed.preventDefault()
      pressed.stopPropagation()
      end(false)
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
    document.addEventListener('pointercancel', onCancel)
    document.addEventListener('keydown', onKey, true)
    // The wheel moves the page under a pointer that is still.
    scroller?.addEventListener('scroll', look)
    letGo.current = () => {
      end(false)
    }
  }, [])
  return { drag, onGrip }
}

/** The class of a row while one of its list is dragged, or into it: that one, and the one the line is drawn beside. */
export function dragClass(
  rows: readonly string[],
  row: string,
  drag: RowDrag | null,
  list: string | null = null,
): string {
  if (drag === null) return ''
  if (row === drag.row) return ' is-dragged'
  const isHere = list === null ? rows.includes(drag.row) : list === drag.list
  if (!isHere || drag.at === rows.indexOf(drag.row)) return ''
  const others = rows.filter((one) => one !== drag.row)
  if (others[drag.at] === row) return ' is-line-before'
  return drag.at === others.length && others.at(-1) === row ? ' is-line-after' : ''
}
