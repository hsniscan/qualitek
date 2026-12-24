import { useCallback, useLayoutEffect, useMemo, useState, type RefObject } from 'react'
import {
  columnsInSight,
  rowsInSight,
  windowOf,
  type BandAt,
  type GridLayout,
  type GridWindow,
  type Viewport,
} from './layout.ts'

export interface InSight {
  /** What is drawn: a little more than what is seen. */
  readonly drawn: GridWindow
  readonly rows: readonly [number, number]
  readonly columns: readonly [number, number]
  readonly way: 1 | -1
  /** How far the table is scrolled sideways, to within a column. */
  readonly left: number
}

export type Room = Pick<Viewport, 'width' | 'height'>

const NOWHERE: Viewport = { top: 0, left: 0, width: 0, height: 0 }

export const viewportOf = (element: HTMLElement | null): Viewport =>
  element === null
    ? NOWHERE
    : {
        top: element.scrollTop,
        left: element.scrollLeft,
        width: element.clientWidth,
        height: element.clientHeight,
      }

/** The size of an element, again whenever it changes. */
export function useRoom(ref: RefObject<HTMLElement | null>): Room {
  const [room, setRoom] = useState<Room>({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const element = ref.current
    if (element === null) return undefined
    const measure = (): void => {
      const { width, height } = viewportOf(element)
      setRoom((last) => (last.width === width && last.height === height ? last : { width, height }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [ref])
  return room
}

/** How far the table is scrolled, kept only as exactly as what is drawn needs it. */
interface Scrolled {
  readonly key: string
  readonly top: number
  readonly left: number
  readonly way: 1 | -1
}

/** What is in sight, after every scroll that changes it. `total`: of the rows that can be drawn. */
export function useInSight(
  layout: GridLayout,
  room: Room,
  rowHeight: number,
  total: number,
  band: BandAt = null,
): { readonly inSight: InSight; readonly onScroll: (element: HTMLElement) => void } {
  const [{ top, left, way }, setScrolled] = useState<Scrolled>({ key: '', top: 0, left: 0, way: 1 })
  const inSight = useMemo<InSight>(() => {
    const view = { ...room, top, left }
    return {
      drawn: windowOf(layout, view, rowHeight, total, band),
      rows: rowsInSight(view, rowHeight, total, band),
      columns: columnsInSight(layout, view),
      way,
      left,
    }
  }, [layout, room, rowHeight, total, band, top, left, way])

  const onScroll = useCallback(
    (element: HTMLElement): void => {
      const view = viewportOf(element)
      const rows = rowsInSight(view, rowHeight, total, band)
      const key = [...rows, ...columnsInSight(layout, view)].join()
      setScrolled((last) => {
        const next = view.top === last.top ? last.way : view.top > last.top ? 1 : -1
        if (last.key === key && last.way === next) return last
        return { key, top: view.top, left: view.left, way: next }
      })
    },
    [layout, rowHeight, total, band],
  )
  return { inSight, onScroll }
}
