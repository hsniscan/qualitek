import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'
import type { CardAt } from './card-reader.ts'

/**
 * Whoever goes from one record to another in the card begins at the top of it, and the link they pressed is gone: the
 * title takes the focus. Whoever goes on in the table meanwhile keeps it there.
 */
export function useFollowed(
  { type, id }: CardAt,
  titleRef: RefObject<HTMLHeadingElement | null>,
): { readonly onFollowed: () => void; readonly scrollRef: RefObject<HTMLDivElement | null> } {
  const scrollRef = useRef<HTMLDivElement>(null)
  const isFollowed = useRef(false)
  const onFollowed = useCallback(() => {
    isFollowed.current = true
  }, [])
  useLayoutEffect(() => {
    if (!isFollowed.current) return
    isFollowed.current = false
    if (scrollRef.current !== null) scrollRef.current.scrollTop = 0
    const title = titleRef.current
    const focused = document.activeElement
    const isElsewhere = focused !== null && focused !== document.body
    if (!isElsewhere || title?.closest('.record-card')?.contains(focused) === true) title?.focus()
  }, [type, id, titleRef])
  return { onFollowed, scrollRef }
}
