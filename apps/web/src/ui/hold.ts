import { useCallback, useLayoutEffect, useRef, useState } from 'react'

/**
 * A press that was meant for the button of before must not be taken by the one that comes in its place: so long nobody
 * may have pressed anything (decision 0023, NK-3 §1).
 */
export const HOLD_MS = 800

export interface Hold {
  readonly isOn: () => boolean
  /** The buttons are other ones from now on, or say something else. */
  readonly begin: () => void
  /** Of every press: false, it is not taken, and it is held for longer. */
  readonly take: () => boolean
  readonly stop: () => void
}

export function createHold(onEnd: () => void): Hold {
  let timer: ReturnType<typeof setTimeout> | undefined
  const begin = (): void => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = undefined
      onEnd()
    }, HOLD_MS)
  }
  return {
    isOn: () => timer !== undefined,
    begin,
    take: () => {
      if (timer === undefined) return true
      begin()
      return false
    },
    stop: () => {
      clearTimeout(timer)
      timer = undefined
    },
  }
}

export interface Held {
  /** For the eye. */
  readonly isHeld: boolean
  readonly take: () => boolean
}

/** Of buttons that are there from the first moment on, and stay what they are: held from when they are drawn. */
export function useHold(): Held {
  const [isHeld, setIsHeld] = useState(true)
  const hold = useRef<Hold | null>(null)
  useLayoutEffect(() => {
    const own = createHold(() => {
      setIsHeld(false)
    })
    own.begin()
    hold.current = own
    return own.stop
  }, [])
  const take = useCallback(() => hold.current?.take() === true, [])
  return { isHeld, take }
}

/** Buttons that say something else from now on: held for as long as nobody can have read them. */
export function useHoldFor(key: string): Held {
  const [free, setFree] = useState<string | null>(null)
  const hold = useRef<Hold | null>(null)
  useLayoutEffect(() => {
    const own = createHold(() => {
      setFree(key)
    })
    own.begin()
    hold.current = own
    return own.stop
  }, [key])
  const take = useCallback(() => hold.current?.take() === true, [])
  return { isHeld: free !== key, take }
}
