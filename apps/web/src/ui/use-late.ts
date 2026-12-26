import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface Late<T> {
  /** Null: it is not there yet. */
  readonly part: T | null
  /** The last time it was wanted it could not be loaded. */
  readonly hasFailed: boolean
}

/**
 * A part of the page that is loaded on its own. `isNear`: it may be wanted soon, and is to open at once then.
 * `isWanted`: the person has asked for it. Whoever presses anything while it is on its way has gone on: it must not
 * come over what they type (`onGiveUp`; also when it could not be loaded). `load` must keep its identity.
 */
export function useLate<T>(
  load: () => Promise<T>,
  { isNear, isWanted }: { readonly isNear: boolean; readonly isWanted: boolean },
  onGiveUp: () => void,
): Late<T> {
  const [part, setPart] = useState<T | null>(null)
  const [hasFailed, setHasFailed] = useState(false)
  const giveUp = useRef(onGiveUp)
  useLayoutEffect(() => {
    giveUp.current = onGiveUp
  })
  const isMissing = part === null

  useEffect(() => {
    if (!isMissing || !(isNear || isWanted)) return
    load().then(
      (loaded) => {
        setPart(() => loaded)
        setHasFailed(false)
      },
      () => {
        // Before it is wanted there is nothing to say of it.
        if (!isWanted) return
        setHasFailed(true)
        giveUp.current()
      },
    )
  }, [load, isMissing, isNear, isWanted])

  const isComing = isWanted && isMissing
  useLayoutEffect(() => {
    if (!isComing) return undefined
    const onPress = (event: Event): void => {
      if (!(event instanceof KeyboardEvent && event.repeat)) giveUp.current()
    }
    window.addEventListener('keydown', onPress, true)
    window.addEventListener('pointerdown', onPress, true)
    return () => {
      window.removeEventListener('keydown', onPress, true)
      window.removeEventListener('pointerdown', onPress, true)
    }
  }, [isComing])

  return { part, hasFailed: hasFailed && !isWanted }
}
