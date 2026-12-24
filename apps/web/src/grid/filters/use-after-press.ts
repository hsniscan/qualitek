import { useCallback, useEffect, useRef } from 'react'

/**
 * Does something at once, or after the press that is going on. A box is left while the pointer goes down
 * on the next thing: a message that comes then moves that thing away from under it, and it is not pressed.
 */
export function useAfterPress(): (act: () => void) => void {
  const isPressing = useRef(false)
  const waiting = useRef<(() => void) | null>(null)
  useEffect(() => {
    let timer: number | undefined
    const onPress = (): void => {
      isPressing.current = true
    }
    const onRelease = (): void => {
      isPressing.current = false
      // The click comes right after the release.
      timer = window.setTimeout(() => {
        waiting.current?.()
        waiting.current = null
      })
    }
    const opts = { capture: true }
    document.addEventListener('pointerdown', onPress, opts)
    document.addEventListener('pointerup', onRelease, opts)
    document.addEventListener('pointercancel', onRelease, opts)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('pointerdown', onPress, opts)
      document.removeEventListener('pointerup', onRelease, opts)
      document.removeEventListener('pointercancel', onRelease, opts)
    }
  }, [])
  return useCallback((act) => {
    if (isPressing.current) waiting.current = act
    else act()
  }, [])
}
