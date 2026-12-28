import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { onLeaving } from '../routing/routing.ts'
import { rowsInSight, rowTop } from './layout.ts'
import type { RowsSeen } from './row-store.ts'
import { viewportOf } from './use-viewport.ts'

/** Where a table is scrolled to. */
export interface GridPlace {
  /** The first row in sight. */
  readonly row: number
  readonly left: number
}

/** A browser refuses to be written to at every step of a scroll: only where it ends is told. */
const REST_MS = 200

export interface KeptPlaceOptions {
  readonly scrollerRef: RefObject<HTMLDivElement | null>
  readonly seen: RowsSeen
  readonly rowHeight: number
  /** Where to begin; read once. */
  readonly place: GridPlace | undefined
  readonly onPlace: ((place: GridPlace) => void) | undefined
}

/**
 * Begins where the page was left, once as many rows are known as are in sight there, unless somebody has scrolled, or
 * has pressed a cell or a key in the table by then: it must not go away under them. And tells where the table comes to
 * rest, and where it is when the page is left (decision 0021, section 3).
 */
export function useKeptPlace(options: KeptPlaceOptions): void {
  const { scrollerRef, seen, rowHeight, place, onPlace } = options
  const waiting = useRef<GridPlace | null>(
    place === undefined || (place.row === 0 && place.left === 0) ? null : place,
  )
  const { total, counted, isEndRead, stale } = seen

  useLayoutEffect(() => {
    const [start, element] = [waiting.current, scrollerRef.current]
    if (start === null || element === null || stale || total === 0) return
    // Not yet as long: the number says whether it ever will be. A screen of rows has to follow the first one as well,
    // or the browser stops short of it and it is not come back to.
    const top = rowTop(start.row, rowHeight)
    const isTooShort = top > 0 && top + element.clientHeight > rowTop(total, rowHeight)
    if (isTooShort && counted === null && !isEndRead) return
    waiting.current = null
    element.scrollTop = Math.min(top, rowTop(total - 1, rowHeight))
    element.scrollLeft = start.left
  }, [scrollerRef, total, counted, isEndRead, stale, rowHeight])

  // Rows of another height: the first one in sight stays it. By where the table was scrolled to before
  // they were drawn, for one that has become shorter does not hold that place any more.
  const scrolled = useRef(0)
  const drawnWith = useRef(rowHeight)
  useLayoutEffect(() => {
    const [before, element] = [drawnWith.current, scrollerRef.current]
    drawnWith.current = rowHeight
    if (before === rowHeight || element === null) return
    element.scrollTop = Math.round((scrolled.current * rowHeight) / before)
  }, [scrollerRef, rowHeight])

  const latest = useRef({ rowHeight, total, onPlace })
  useEffect(() => {
    latest.current = { rowHeight, total, onPlace }
  }, [rowHeight, total, onPlace])

  useEffect(() => {
    const element = scrollerRef.current
    if (element === null) return undefined
    let timer: number | null = null
    const tell = (): void => {
      if (timer === null) return
      window.clearTimeout(timer)
      timer = null
      const view = viewportOf(element)
      const now = latest.current
      const [row] = rowsInSight(view, now.rowHeight, now.total)
      now.onPlace?.({ row, left: view.left })
    }
    const onScroll = (): void => {
      waiting.current = null
      scrolled.current = element.scrollTop
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(tell, REST_MS)
    }
    const stay = (): void => {
      waiting.current = null
    }
    element.addEventListener('scroll', onScroll, { passive: true })
    element.addEventListener('pointerdown', stay, true)
    element.addEventListener('keydown', stay, true)
    const stop = onLeaving(tell)
    return () => {
      element.removeEventListener('scroll', onScroll)
      element.removeEventListener('pointerdown', stay, true)
      element.removeEventListener('keydown', stay, true)
      stop()
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [scrollerRef])
}
