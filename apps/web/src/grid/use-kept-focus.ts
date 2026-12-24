import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type RefObject,
} from 'react'

export interface KeptFocus {
  readonly gridRef: RefObject<HTMLDivElement | null>
  /** The cell somebody stands on; the focus is in its editor while it is open. */
  readonly cellRef: RefObject<HTMLDivElement | null>
  readonly focused: boolean
  /** From now on the focus belongs in the table: somebody pressed a cell of it. */
  readonly hold: () => void
  readonly onFocus: () => void
  /** True: the person has gone to something else on the page, and not only to another window. */
  readonly onBlur: (event: FocusEvent) => boolean
}

/**
 * Keeps the focus in the table while its elements come and go. One that is taken away tells of no blur,
 * so the cell that is drawn in its place gets the focus back; the table itself when there is no cell.
 * `cell`: what says that it may be another element now; null: nobody stands on one.
 */
export function useKeptFocus(cell: string | null): KeptFocus {
  const gridRef = useRef<HTMLDivElement>(null)
  const cellRef = useRef<HTMLDivElement>(null)
  const holds = useRef(false)
  const [focused, setFocused] = useState(false)

  useLayoutEffect(() => {
    if (!holds.current) return
    const inside = cellRef.current?.querySelector<HTMLElement>('[data-editor]')
    const target = cell === null ? gridRef.current : (inside ?? cellRef.current)
    if (document.activeElement !== target) target?.focus({ preventScroll: true })
  }, [cell])

  const hold = useCallback(() => {
    holds.current = true
  }, [])
  const onFocus = useCallback(() => {
    holds.current = true
    setFocused(true)
  }, [])
  const onBlur = useCallback((event: FocusEvent) => {
    const next = event.relatedTarget
    if (!event.target.isConnected) return false
    if (next instanceof Node && gridRef.current?.contains(next) === true) return false
    holds.current = false
    setFocused(false)
    return document.activeElement !== event.target
  }, [])
  return { gridRef, cellRef, focused, hold, onFocus, onBlur }
}
