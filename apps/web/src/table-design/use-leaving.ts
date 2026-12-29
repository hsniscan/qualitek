import { useEffect, useState } from 'react'

export interface LeavingOptions<Way> {
  /** Something would be missed: they are asked first. */
  readonly isKept: boolean
  /** What is on its way to the server; what is only asked is not waited for. */
  readonly work: string | null
  /** Leaves. */
  readonly go: (way: Way) => void
}
export interface Leaving<Way> {
  /** The question; another number when the browser has closed the panel under it. */
  readonly asking: { readonly way: Way; readonly at: number } | null
  /** Goes, or asks first. */
  readonly leave: (way: Way) => void
  /** What they answer. */
  readonly go: () => void
  readonly stay: () => void
}

/**
 * How a panel is left in which something is changed for everybody (decision 0031, section 2; decision 0032, D10): with
 * the cross, Escape, the back button or a press beside it they are asked first, and when the page itself is closed the
 * browser asks.
 */
export function useLeaving<Way>({ isKept, work, go }: LeavingOptions<Way>): Leaving<Way> {
  const [asking, setAsking] = useState<Leaving<Way>['asking']>(null)
  useEffect(() => {
    if (!isKept && work === null) return undefined
    const ask = (event: BeforeUnloadEvent): void => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', ask)
    return () => {
      window.removeEventListener('beforeunload', ask)
    }
  }, [isKept, work])
  return {
    asking,
    leave: (way) => {
      if (work !== null && work !== 'asking') return
      if (isKept) setAsking((last) => ({ way, at: (last?.at ?? 0) + 1 }))
      else go(way)
    },
    go: () => {
      setAsking(null)
      if (asking !== null) go(asking.way)
    },
    stay: () => {
      setAsking(null)
    },
  }
}
