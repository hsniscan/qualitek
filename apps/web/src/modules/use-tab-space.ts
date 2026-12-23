import { useLayoutEffect, useState, type RefObject } from 'react'
import type { TabSpace } from './fitting-tabs.ts'

/** The width a tab wants: a long name in a narrow row is drawn cut, and still wants all of it. */
function wantedWidth(tab: HTMLElement): number {
  const link = tab.firstElementChild
  if (!(link instanceof HTMLElement)) return tab.offsetWidth
  return tab.offsetWidth - link.offsetWidth + link.scrollWidth
}

const isSame = (a: TabSpace | null, b: TabSpace): boolean =>
  a?.available === b.available && a.widths.join() === b.widths.join()

/**
 * Measures the row and its tabs, again whenever one of them changes its width: the window, the
 * language, the typeface that arrives late. `names` is what the tabs say. Null without a layout.
 */
export function useTabSpace(rowRef: RefObject<HTMLElement | null>, names: string): TabSpace | null {
  const [space, setSpace] = useState<TabSpace | null>(null)
  useLayoutEffect(() => {
    const row = rowRef.current
    if (row === null || typeof ResizeObserver === 'undefined') return undefined
    const tabs = [...row.querySelectorAll<HTMLElement>('.tab')]
    const observer = new ResizeObserver(() => {
      const next = { widths: tabs.map(wantedWidth), available: row.clientWidth }
      setSpace((last) => (isSame(last, next) ? last : next))
    })
    for (const element of [row, ...tabs]) observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [rowRef, names])
  return space
}
