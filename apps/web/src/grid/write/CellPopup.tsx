import {
  useLayoutEffect,
  useRef,
  type ReactElement,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from 'react'
import { createPortal } from 'react-dom'

// What belongs to a cell and does not fit into it: its list, or what is wrong with it. Over the table and not
// in it, where the edge would cut it off.

const GAP = 4
/** Between the list and the edge of the card. */
const EDGE = 16

// A cell is one of the table, or a value of the card of a record (card/WrittenValue.tsx).
const CELL = '.grid-cell, .record-edit'
const SCROLLER = '.grid-scroller, .record-body'
const FRAME = '.grid-frame, .record-card'

export interface CellPopupProps {
  /** An element in the cell. */
  readonly anchor: RefObject<HTMLElement | null>
  /** The frame of the table or the card; null: the cell is not on the page yet. */
  readonly frame: HTMLElement | null
  readonly className: string
  readonly children: ReactNode
}

/** Under the cell, or over it where there is no room; away while the cell is out of sight. */
function place(popup: HTMLElement, cell: Element, frame: HTMLElement): void {
  const scroller = cell.closest(SCROLLER)
  if (scroller === null) return
  // On a card the box is larger than the place of its value.
  const box = cell.querySelector('.cell-box') ?? cell
  const isOnCard = frame.matches('.record-card')
  const [at, around, seen] = [isOnCard ? box : cell, frame, scroller].map((one) =>
    one.getBoundingClientRect(),
  )
  if (at === undefined || around === undefined || seen === undefined) return
  // The card cuts off what goes past its edge.
  const end = isOnCard ? Math.min(window.innerHeight, around.bottom) : window.innerHeight
  const [under, over] = [end - at.bottom - GAP, at.top - GAP]
  // A list is no higher than the larger of the two; what is in it gives way (record-card.css).
  if (isOnCard) {
    const room = Math.max(under, over - Math.max(0, around.top)) - EDGE / 2
    popup.style.maxHeight = `${String(room)}px`
  }
  const { offsetWidth: width, offsetHeight: height } = popup
  const isAway =
    at.bottom <= seen.top || at.top >= seen.bottom || at.right <= seen.left || at.left >= seen.right
  const below = at.bottom + GAP
  const above = over - height
  const isBelow = height <= under || above < 0
  const left = Math.min(at.left, around.right - width - (isOnCard ? EDGE : 0))
  popup.style.visibility = isAway ? 'hidden' : 'visible'
  popup.style.top = `${String((isBelow ? below : above) - around.top)}px`
  popup.style.left = `${String(Math.max(0, left - around.left))}px`
}

const keepFocus = (event: SyntheticEvent): void => {
  event.preventDefault()
}

export function CellPopup(props: CellPopupProps): ReactElement | null {
  const { anchor, frame, className, children } = props
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const cell = anchor.current?.closest(CELL)
    if (cell == null || frame === null) return undefined
    const scroller = cell.closest(SCROLLER)
    const follow = (): void => {
      if (ref.current !== null) place(ref.current, cell, frame)
    }
    follow()
    scroller?.addEventListener('scroll', follow, { passive: true })
    window.addEventListener('resize', follow)
    return () => {
      scroller?.removeEventListener('scroll', follow)
      window.removeEventListener('resize', follow)
    }
  })
  if (frame === null) return null
  return createPortal(
    <div
      ref={ref}
      data-editor=""
      className={['cell-popup', className].join(' ')}
      // The cell keeps the focus, wherever in here is pressed: leaving its box would write the half text.
      onPointerDown={keepFocus}
      onMouseDown={keepFocus}
    >
      {children}
    </div>,
    frame,
  )
}

export const frameOf = (element: Element | null): HTMLElement | null =>
  element?.closest<HTMLElement>(FRAME) ?? null
