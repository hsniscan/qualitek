import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { dragClass, ROW, useRowDrag } from '../table-design/use-row-drag.ts'
import { nextPlace, type Place } from './box-draft.ts'
import type { ShownTab } from './card-draft.ts'

// How a box is put elsewhere on the page it stands on (decision 0032, 7c, Parça D): dragged by its grip, with the arrow keys
// on that, or with the two buttons under it. All of them come to one thing, and the focus stays on what did it.

/** What moved it: its grip, or one of the two buttons. */
type Held = 'grip' | -1 | 1

/** Of one box. */
export interface BoxPlace {
  /** Its class while one is dragged. */
  readonly dragged: string
  /** The two buttons stand under its name. */
  readonly isOpen: boolean
  readonly onOpen: () => void
  readonly onGrip: (event: PointerEvent<HTMLElement>) => void
  readonly canStep: (way: -1 | 1) => boolean
  readonly onStep: (way: -1 | 1, held: Held) => void
}
export interface BoxPlacesProps {
  /** Those it can be in: all of the card, or the one whose page this is. */
  readonly tabs: readonly Pick<ShownTab, 'key' | 'boxes'>[]
  /** Nothing is moved now. */
  readonly isShut: boolean
  /** Says whether it was done. */
  readonly onPut: (box: string, place: Place) => boolean
}
export interface BoxPlaces {
  /** On what all the boxes are in. */
  readonly rootRef: RefObject<HTMLDivElement | null>
  readonly isDragging: boolean
  readonly placeOf: (box: string) => BoxPlace
  /** The class of a tab: where nothing else is in it, the line stands under its name. */
  readonly lineIn: (tab: string) => string
}

export function useBoxPlaces({ tabs, isShut, onPut }: BoxPlacesProps): BoxPlaces {
  const rootRef = useRef<HTMLDivElement>(null)
  const [opened, setOpened] = useState<string | null>(null)
  const moved = useRef<{ readonly box: string; readonly held: Held } | null>(null)
  const put = (box: string, place: Place, held: Held): void => {
    if (isShut) return
    moved.current = { box, held }
    if (!onPut(box, place)) moved.current = null
  }
  const { drag, onGrip } = useRowDrag((box, at, list) => {
    // On the page of one tab the list has no name: there is no other.
    const tab = list ?? tabs[0]?.key
    if (tab !== undefined) put(box, { tab, at }, 'grip')
  })
  // In another tab it is drawn anew: the focus goes with it, and what has it is in sight.
  useLayoutEffect(() => {
    const now = moved.current
    moved.current = null
    if (now === null) return
    const item = [...(rootRef.current?.querySelectorAll(`[${ROW}]`) ?? [])].find(
      (one) => one.getAttribute(ROW) === now.box,
    )
    const what =
      now.held === 'grip'
        ? '.layout-grip'
        : `.layout-steps button:${now.held === 1 ? 'last' : 'first'}-child`
    const target = item?.querySelector<HTMLElement>(what)
    target?.focus({ preventScroll: true })
    // Missing where nothing is laid out.
    if (typeof target?.scrollIntoView === 'function') target.scrollIntoView({ block: 'nearest' })
  }, [tabs])
  // What was asked for at the end of the page is not to be looked for.
  useLayoutEffect(() => {
    const strip = opened === null ? null : rootRef.current?.querySelector('.layout-steps')
    if (typeof strip?.scrollIntoView === 'function') strip.scrollIntoView({ block: 'nearest' })
  }, [opened])

  const isOnly = tabs.length === 1
  return {
    ...{ rootRef, isDragging: drag !== null },
    placeOf: (box) => {
      const tab = tabs.find(({ boxes }) => boxes.some(({ key }) => key === box))
      const rows = tab?.boxes.map(({ key }) => key) ?? []
      const step = (way: -1 | 1): Place | null => (isShut ? null : nextPlace(tabs, box, way))
      return {
        dragged: dragClass(rows, box, drag, isOnly ? null : tab?.key),
        isOpen: opened === box,
        onOpen: () => {
          if (!isShut) setOpened((last) => (last === box ? null : box))
        },
        onGrip: (event) => {
          if (!isShut) onGrip(event)
        },
        canStep: (way) => step(way) !== null,
        onStep: (way, held) => {
          const place = step(way)
          if (place !== null) put(box, place, held)
        },
      }
    },
    lineIn: (tab) => {
      const own = tabs.find(({ key }) => key === tab)
      const isHere = drag !== null && drag.list === tab
      return isHere && own?.boxes.length === 0 ? ' is-line-after' : ''
    },
  }
}
