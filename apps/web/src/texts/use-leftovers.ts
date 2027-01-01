import { useCallback, useEffect, useState } from 'react'
import type { WriteStore } from '../grid/write/write-store.ts'
import type { Leftovers } from './leftovers.ts'

/** So long after the last cell was written it is asked again. */
const QUIET_MS = 3000

/**
 * What an upload left behind in the table on screen; null: nothing, or it is not known. `turn`: another number, and
 * records were written by something else than its cells.
 */
export function useLeftovers(
  read: () => Promise<Leftovers | null>,
  turn: number,
  store: WriteStore | undefined,
): {
  readonly left: Leftovers | null
  /** It could not be read, and nothing is known of it from before. */
  readonly hasFailed: boolean
  readonly readAgain: () => void
} {
  const [left, setLeft] = useState<Leftovers | null>(null)
  const [hasFailed, setHasFailed] = useState(false)
  const [again, setAgain] = useState(0)
  const readAgain = useCallback(() => {
    setHasFailed(false)
    setAgain((times) => times + 1)
  }, [])
  useEffect(() => {
    let isWanted = true
    void read().then((found) => {
      // What is on screen stays while the server does not answer.
      if (!isWanted) return
      if (found !== null) setLeft(found)
      setHasFailed(found === null)
    })
    return () => {
      isWanted = false
    }
  }, [read, turn, again])

  const isShown = left !== null && (left.groups.length > 0 || (left.doubtful ?? 0) > 0)
  useEffect(() => {
    if (store === undefined || !isShown) return undefined
    let since = store.turn()
    let timer: ReturnType<typeof setTimeout> | undefined
    const end = store.subscribe(() => {
      if (store.changedSince(since).size === 0) return
      since = store.turn()
      clearTimeout(timer)
      timer = setTimeout(readAgain, QUIET_MS)
    })
    return () => {
      end()
      clearTimeout(timer)
    }
  }, [store, isShown, readAgain])
  return { left, hasFailed: hasFailed && left === null, readAgain }
}
