import { useLayoutEffect, useState, type RefObject } from 'react'

export interface BarRoom {
  /** The width of the whole bar over the table; 0: not laid out yet. */
  readonly bar: number
  /** What the buttons at its end leave of it. */
  readonly beside: number
}

const GAP = 8

/**
 * Measured from what stands around the filters, not from their own box: that one changes with the rows
 * they are put in, and which rows those are is worked out from this.
 */
export function useBarRoom(filtersRef: RefObject<HTMLElement | null>): BarRoom {
  const [room, setRoom] = useState<BarRoom>({ bar: 0, beside: 0 })
  useLayoutEffect(() => {
    const bar = filtersRef.current?.parentElement
    const ends = filtersRef.current?.nextElementSibling
    if (bar === null || bar === undefined) return undefined
    const measure = (): void => {
      const { clientWidth } = bar
      const taken = ends == null ? 0 : Math.ceil(ends.getBoundingClientRect().width) + GAP
      const next = { bar: clientWidth, beside: Math.max(0, clientWidth - taken) }
      setRoom((last) => (last.bar === next.bar && last.beside === next.beside ? last : next))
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
