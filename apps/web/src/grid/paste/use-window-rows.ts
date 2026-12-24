import { useLayoutEffect, useState, type RefObject } from 'react'

// Which rows of a long list are drawn: those in sight and some around them. All rows are of one height. And how wide
// the place is they are in.

export interface RowWindow {
  readonly from: number
  readonly to: number
  readonly width: number
  readonly onScroll: () => void
}

/** Drawn over and under what is seen, so that a turn of the wheel shows no empty place. */
const AROUND = 12
/** Where nothing is laid out (a test without a browser), and before it is. */
const USUAL_HEIGHT = 600
const USUAL_WIDTH = 1200

export function useWindowRows(
  scrollerRef: RefObject<HTMLElement | null>,
  count: number,
  rowHeight: number,
): RowWindow {
  const [seen, setSeen] = useState({ top: 0, height: USUAL_HEIGHT, width: USUAL_WIDTH })
  const read = (): void => {
    const element = scrollerRef.current
    if (element === null) return
    const top = Math.floor(element.scrollTop / rowHeight) * rowHeight
    const height = element.clientHeight === 0 ? USUAL_HEIGHT : element.clientHeight
    setSeen((last) =>
      last.top === top && last.height === height ? last : { ...last, top, height },
    )
  }
  useLayoutEffect(() => {
    const element = scrollerRef.current
    if (element === null || typeof ResizeObserver === 'undefined') return undefined
    const measure = (): void => {
      const { clientHeight: height, clientWidth: width } = element
      if (height > 0 && width > 0) setSeen((last) => ({ ...last, height, width }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [scrollerRef])
  const first = Math.floor(seen.top / rowHeight)
  return {
    width: seen.width,
    from: Math.max(0, Math.min(first - AROUND, count)),
    to: Math.min(count, first + Math.ceil(seen.height / rowHeight) + AROUND),
    onScroll: read,
  }
}
