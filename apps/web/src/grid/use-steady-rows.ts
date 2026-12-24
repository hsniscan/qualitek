import { useLayoutEffect, useRef, type RefObject } from 'react'
import { rowTop, type BandAt } from './layout.ts'
import { rowName } from './row-name.ts'
import type { RowsSeen } from './row-store.ts'
import type { ActiveCell } from './use-active-cell.ts'
import { viewportOf } from './use-viewport.ts'

interface Anchor {
  readonly name: string
  readonly top: number
  readonly rowHeight: number
}

export interface SteadyRowsOptions {
  readonly scrollerRef: RefObject<HTMLDivElement | null>
  readonly seen: RowsSeen
  readonly rowHeight: number
  readonly band: BandAt
  readonly active: ActiveCell | null
  /** The table draws what is in sight now. */
  readonly onScroll: (element: HTMLElement) => void
}

/**
 * The rows under the list stay where they are on screen while it becomes longer or shorter over them: it is counted
 * after its first page is there, and others add to it. Without that the row somebody types in would go from under
 * their eyes. Only for one that is in sight: whoever looks at the list goes on seeing that.
 */
export function useSteadyRows(options: SteadyRowsOptions): void {
  const { scrollerRef, seen, rowHeight, band, active, onScroll } = options
  const { newRows, placeOf } = seen
  const own = active?.record?.isNew === undefined ? undefined : active.record
  const row = own ?? newRows[0]
  const name = row === undefined ? null : rowName(row)
  const place = name === null ? null : placeOf(name)
  const before = useRef<Anchor | null>(null)
  useLayoutEffect(() => {
    const was = before.current
    const top = place === null ? null : rowTop(place, rowHeight, band)
    before.current = name === null || top === null ? null : { name, top, rowHeight }
    const element = scrollerRef.current
    if (element === null || top === null || was === null) return
    if (was.name !== name || was.top === top || was.rowHeight !== rowHeight) return
    const view = viewportOf(element)
    if (was.top + rowHeight <= view.top || was.top >= view.top + view.height) return
    element.scrollTop = view.top + top - was.top
    onScroll(element)
  }, [scrollerRef, name, place, rowHeight, band, onScroll])
}
