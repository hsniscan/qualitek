import { useEffect, useRef, useState } from 'react'
import type { NearNumbers } from '../api/records-client.ts'

/** Longer than this nobody waits for it: the record can be opened without it (decision 0024, section 10.3). */
const LONGEST_MS = 1000

export type Found =
  { readonly is: 'looking' | 'failed' } | { readonly is: 'found'; readonly numbers: NearNumbers }

/**
 * What the number may have been meant to be: asked once, and once is what the window is told. An answer that comes
 * after it was given up changes nothing any more. Null: it could not be asked.
 */
export function useFoundNumbers(ask: () => Promise<NearNumbers | null>): Found {
  const [found, setFound] = useState<Found>({ is: 'looking' })
  const first = useRef(ask)
  useEffect(() => {
    let isOver = false
    const settle = (next: Found): void => {
      if (isOver) return
      isOver = true
      setFound(next)
    }
    const failed = (): void => {
      settle({ is: 'failed' })
    }
    const timer = window.setTimeout(failed, LONGEST_MS)
    first.current().then((numbers) => {
      settle(numbers === null ? { is: 'failed' } : { is: 'found', numbers })
    }, failed)
    return () => {
      isOver = true
      window.clearTimeout(timer)
    }
  }, [])
  return found
}
