import { useLayoutEffect, useRef, type RefObject } from 'react'
import { lead } from './lead.ts'

/** Null: they were not in the table. */
export type WasInRef = RefObject<'reading' | 'writing' | null>

export interface ReturnOptions {
  /** Kept by whoever draws the table anew: the person was in it when it was taken away. */
  readonly wasInRef: WasInRef | undefined
  readonly gridRef: RefObject<HTMLElement | null>
  /** There are cells in it that this person may write in. */
  readonly canWrite: boolean
  /** They are in it again, and on no cell. */
  readonly onBack: (was: 'reading' | 'writing') => void
}

/**
 * A table that is read anew, because the rights are others now, is another one: whoever was in it is in it
 * again, but on no cell. Nobody knows whether the one they were in is still open to them, and what they go on
 * typing must not open the first one there is.
 */
export function useReturn({ wasInRef, gridRef, canWrite, onBack }: ReturnOptions): void {
  const back = useRef(onBack)
  useLayoutEffect(() => {
    if (wasInRef === undefined) return undefined
    const grid = gridRef.current
    // Gone to something else meanwhile, they stay there.
    const was = wasInRef.current
    if (was !== null && document.activeElement === document.body) {
      lead(grid)
      back.current(was)
    }
    wasInRef.current = null
    return () => {
      const isIn = grid?.contains(document.activeElement) === true
      wasInRef.current = isIn ? (canWrite ? 'writing' : 'reading') : null
    }
  }, [wasInRef, gridRef, canWrite])
}
