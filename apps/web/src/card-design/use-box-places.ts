import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { dragClass, ROW, useRowDrag } from '../table-design/use-row-drag.ts'
import { nextPlace, type Place } from './box-draft.ts'
import { GENERAL, type ShownTab } from './card-draft.ts'
import { besideAt, nextBeside } from './tab-draft.ts'

// How a box, or a tab with all its boxes, is put elsewhere on the page it stands on (decision 0032, 7c, Parça D): dragged
// by its grip, with the arrow keys on that, or with the two buttons under it. All of them come to one thing, and the focus
// stays on what did it. The boxes are rows within a tab, which is a row itself: each kind is dragged and looked for alone.

/** What moved it: its grip, or one of the two buttons. */
type Held = 'grip' | -1 | 1
interface Item {
  readonly is: 'box' | 'tab'
  readonly key: string
}
/** What each kind is drawn as. */
const FRAME: Readonly<Record<Item['is'], string>> = { box: 'card-box', tab: 'card-tab' }

/** Of one box or tab. */
export interface Moving {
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
  /** Those a box can be in: all of the card, or the one whose page this is. */
  readonly tabs: readonly Pick<ShownTab, 'key' | 'boxes'>[]
  /** Nothing is moved now. */
  readonly isShut: boolean
  /** Says whether it was done. */
  readonly onPut: (box: string, place: Place) => boolean
  /** The same for a tab, to the right of that one; not on the page of one. */
  readonly onPutTab?: (tab: string, after: string) => boolean
}
export interface BoxPlaces {
  /** On what all of them are in. */
  readonly rootRef: RefObject<HTMLDivElement | null>
  readonly isDragging: boolean
  readonly placeOf: (box: string) => Moving
  /** Null: the first one stays where it is. */
  readonly placeOfTab: (tab: string) => Moving | null
  /** The class of a tab: where nothing else is in it, the line of a box stands under its name. */
  readonly lineIn: (tab: string) => string
}

export function useBoxPlaces({ tabs, isShut, onPut, onPutTab }: BoxPlacesProps): BoxPlaces {
  const rootRef = useRef<HTMLDivElement>(null)
  const [opened, setOpened] = useState<Item | null>(null)
  const moved = useRef<{ readonly item: Item; readonly held: Held } | null>(null)
  const act = (item: Item, held: Held, put: () => boolean | undefined): void => {
    if (isShut) return
    moved.current = { item, held }
    if (put() !== true) moved.current = null
  }
  const boxes = useRowDrag((key, at, list) => {
    // On the page of one tab the list has no name: there is no other.
    const tab = list ?? tabs[0]?.key
    if (tab !== undefined) act({ is: 'box', key }, 'grip', () => onPut(key, { tab, at }))
  })
  // The first tab is no row: nothing comes before it.
  const rows = tabs.map(({ key }) => key).filter((key) => key !== GENERAL)
  const whole = useRowDrag((key, at) => {
    const after = besideAt(tabs, key, at)
    if (after !== null) act({ is: 'tab', key }, 'grip', () => onPutTab?.(key, after))
  })
  const isDragging = boxes.drag !== null || whole.drag !== null
  // In another tab it is drawn anew: the focus goes with it, and what has it is in sight.
  useLayoutEffect(() => {
    const now = moved.current
    moved.current = null
    if (now === null) return
    const { is, key } = now.item
    const all = [...(rootRef.current?.querySelectorAll(`.${FRAME[is]}[${ROW}]`) ?? [])]
    const item = all.find((one) => one.getAttribute(ROW) === key)
    // Its own come before those of what is in it.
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

  /** `stepOf`: what one step does; null: there is none. */
  const movingOf = (
    item: Item,
    { onGrip }: Pick<typeof boxes, 'onGrip'>,
    stepOf: (way: -1 | 1) => (() => boolean | undefined) | null,
  ): Omit<Moving, 'dragged'> => {
    const isOpen = opened?.is === item.is && opened.key === item.key
    return {
      isOpen,
      onOpen: () => {
        if (!isShut) setOpened(isOpen ? null : item)
      },
      onGrip: (event) => {
        // One at a time: another finger may be on another one.
        if (!isShut && !isDragging) onGrip(event)
      },
      canStep: (way) => !isShut && stepOf(way) !== null,
      onStep: (way, held) => {
        const step = stepOf(way)
        if (step !== null) act(item, held, step)
      },
    }
  }
  const isOnly = tabs.length === 1
  return {
    ...{ rootRef, isDragging },
    placeOf: (box) => {
      const tab = tabs.find((one) => one.boxes.some(({ key }) => key === box))
      const beside = tab?.boxes.map(({ key }) => key) ?? []
      return {
        dragged: dragClass(beside, box, boxes.drag, isOnly ? null : tab?.key),
        ...movingOf({ is: 'box', key: box }, boxes, (way) => {
          const place = nextPlace(tabs, box, way)
          return place === null ? null : () => onPut(box, place)
        }),
      }
    },
    placeOfTab: (tab) =>
      tab === GENERAL
        ? null
        : {
            dragged: dragClass(rows, tab, whole.drag),
            ...movingOf({ is: 'tab', key: tab }, whole, (way) => {
              const after = nextBeside(tabs, tab, way)
              return after === null ? null : () => onPutTab?.(tab, after)
            }),
          },
    lineIn: (tab) => {
      const own = tabs.find(({ key }) => key === tab)
      const isHere = boxes.drag !== null && boxes.drag.list === tab
      return isHere && own?.boxes.length === 0 ? ' is-line-after' : ''
    },
  }
}
