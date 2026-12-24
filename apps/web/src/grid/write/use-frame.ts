import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { frameOf } from './CellPopup.tsx'

/** An element in a cell and the frame of its table, which is known once the element is on the page. */
export function useFrame<E extends HTMLElement>(): {
  readonly anchor: RefObject<E | null>
  readonly frame: HTMLElement | null
} {
  const anchor = useRef<E>(null)
  const [frame, setFrame] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    setFrame(frameOf(anchor.current))
  }, [])
  return { anchor, frame }
}
