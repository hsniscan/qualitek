import { useCallback, useLayoutEffect, useRef, useState } from 'react'

// What a press on a cell comes to (decision 0024, section 1). Between the press and the release the hand may
// slide, the row may be drawn anew and the list may become another one, and then the browser tells of a click
// on something else, or of none. So the cell is held from the press on, by its record and its column, and only
// here is it decided whether that one is chosen or none is.

/** A hand that presses slides this far; whoever selects a text goes further. In pixels, as Windows has it. */
const SLIDE = 4

export interface Press {
  readonly by: 'mouse' | 'pen' | 'touch'
  readonly row: number
  /** Of its column. */
  readonly path: string
  /** Null for a heading, and for a row that is still on its way: that one is a place in this list. */
  readonly record: string | null
  readonly list: number
  /** Of such a row: what it is counted from (row-store.ts); null: nothing. */
  readonly anchor: number | null
  readonly x: number
  readonly y: number
}

/** What a press is told by: also of a mouse where nothing says so. */
export const pressedBy = ({ pointerType }: { readonly pointerType: string }): Press['by'] =>
  pointerType === 'touch' || pointerType === 'pen' ? pointerType : 'mouse'

/**
 * Whether the button was let go of where it was pressed, and not to select a text. `isThere`: that is the cell
 * that was pressed. Of a hand that only slid no text stays selected.
 */
export function isClick(
  press: Press,
  { clientX, clientY }: { readonly clientX: number; readonly clientY: number },
  isThere: () => boolean,
): boolean {
  const selection = window.getSelection()
  const isSelected = selection?.isCollapsed === false
  if (Math.hypot(clientX - press.x, clientY - press.y) > SLIDE) return !isSelected && isThere()
  if (isSelected) selection.removeAllRanges()
  return true
}

export interface Presses {
  /** The button of the mouse is down. */
  readonly isDown: boolean
  readonly begin: (press: Press) => void
  /** The one that is on, or that the click belongs to; it is given away once. */
  readonly take: () => Press | null
  /** A key was pressed: with a mouse they are in that cell by now, and nothing comes of the release any more. */
  readonly drop: () => void
}

/**
 * `onEnd`: the button was let go of, wherever; null: the browser has made something else of it. True: the click
 * that is still to come belongs to it.
 */
export function usePress(onEnd: (press: Press, release: PointerEvent | null) => boolean): Presses {
  const [isDown, setIsDown] = useState(false)
  const last = useRef<Press | null>(null)
  const ends = useRef(onEnd)
  useLayoutEffect(() => {
    ends.current = onEnd
  })
  const unlisten = useRef<(() => void) | null>(null)
  const stop = useCallback(() => {
    unlisten.current?.()
    unlisten.current = null
    setIsDown(false)
  }, [])
  useLayoutEffect(() => () => unlisten.current?.(), [])

  const begin = useCallback(
    (press: Press) => {
      stop()
      last.current = press
      const end = (event: PointerEvent): void => {
        stop()
        if (!ends.current(press, event.type === 'pointerup' ? event : null)) last.current = null
      }
      window.addEventListener('pointerup', end, true)
      window.addEventListener('pointercancel', end, true)
      unlisten.current = () => {
        window.removeEventListener('pointerup', end, true)
        window.removeEventListener('pointercancel', end, true)
      }
      setIsDown(press.by === 'mouse')
    },
    [stop],
  )
  const take = useCallback(() => {
    const press = last.current
    last.current = null
    if (unlisten.current !== null) stop()
    return press
  }, [stop])
  const drop = useCallback(() => {
    if (unlisten.current === null || last.current?.by !== 'mouse') return
    stop()
    last.current = null
  }, [stop])
  return { isDown, begin, take, drop }
}
