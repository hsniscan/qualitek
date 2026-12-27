import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as Pressed,
} from 'react'

// Dragging a row of a list to another place in it, by its grip and nothing else, so that a finger anywhere else scrolls the
// list (decision 0031, 6b-6, Adım 3). The list stays as it is until the row is let go of: a line shows where it goes.

/** On the item of a list, for `useRowDrag` and for whoever looks for it. */
export const ROW = 'data-row'
/** So near the edge of what is scrolled it moves on by itself, the faster the nearer. */
const EDGE = 56
const FASTEST = 18

export interface RowDrag {
  readonly row: string
  readonly from: number
  /** How many of the others stand before it if it is let go of now. */
  readonly at: number
}

/** `onDrop`: at another place than it had. */
export function useRowDrag(onDrop: (row: string, at: number) => void): {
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
    const list = item?.parentElement
    if (event.button !== 0 || letGo.current !== null || item == null || list == null) return
    const row = item.getAttribute(ROW) ?? ''
    const { pointerId, clientY: startY } = event
    const scroller = list.closest('.filter-panel-body')
    const startTop = scroller?.scrollTop ?? 0
    // Missing where nothing is laid out.
    if (typeof grip.setPointerCapture === 'function') grip.setPointerCapture(pointerId)
    let y = startY
    let frame = 0
    const placeOf = (): number => [...list.children].indexOf(item)
    let shown: RowDrag = { row, from: placeOf(), at: placeOf() }
    setDrag(shown)

    const look = (): void => {
      const gone = (scroller?.scrollTop ?? 0) - startTop
      item.style.setProperty('--dragged', `${String(y - startY + gone)}px`)
      const at = [...list.children].filter((one) => {
        const { top, bottom } = one.getBoundingClientRect()
        return one !== item && (top + bottom) / 2 < y
      }).length
      if (at === shown.at) return
      shown = { ...shown, at }
      setDrag(shown)
    }
    const roll = (): void => {
      frame = 0
      if (scroller === null) return
      const { top, bottom } = scroller.getBoundingClientRect()
      const over = y < top + EDGE ? y - top - EDGE : Math.max(0, y - bottom + EDGE)
      const before = scroller.scrollTop
      const step = Math.min(1, Math.abs(over) / EDGE) * FASTEST
      scroller.scrollTop += Math.sign(over) * Math.ceil(step)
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
      cancelAnimationFrame(frame)
      item.style.removeProperty('--dragged')
      letGo.current = null
      setDrag(null)
      // The list may be another one by now: it goes to where the line was.
      if (isDropped && item.isConnected && shown.at !== placeOf()) latest.current(row, shown.at)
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
    letGo.current = () => {
      end(false)
    }
  }, [])
  return { drag, onGrip }
}

/** The class of a row while one of its list is dragged: that one, and the one the line is drawn beside. */
export function dragClass(rows: readonly string[], row: string, drag: RowDrag | null): string {
  if (drag === null || !rows.includes(drag.row)) return ''
  if (row === drag.row) return ' is-dragged'
  if (drag.at === rows.indexOf(drag.row)) return ''
  const others = rows.filter((one) => one !== drag.row)
  if (others[drag.at] === row) return ' is-line-before'
  return drag.at === others.length && others.at(-1) === row ? ' is-line-after' : ''
}
