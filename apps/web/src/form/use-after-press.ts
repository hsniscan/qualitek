import { useCallback, useEffect, useRef } from 'react'

/**
 * Runs something at once, or, while the mouse or a finger is down, when it is up again: what is said when a box
 * is left moves the buttons, and a press that began on one of them must end on it to count.
 */
export function useAfterPress(): (run: () => void) => void {
  const isDown = useRef(false)
  const waiting = useRef<readonly (() => void)[]>([])

  useEffect(() => {
    let timer: number | undefined
    const press = (): void => {
      window.clearTimeout(timer)
      isDown.current = true
    }
    // The click comes after both of them, before any timer.
    const release = (): void => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        isDown.current = false
        const runs = waiting.current
        waiting.current = []
        for (const run of runs) run()
      })
    }
    // After a tap the mouse events come alone, once the finger is up.
    const listeners = [
      ['pointerdown', press],
      ['mousedown', press],
      ['pointerup', release],
      ['mouseup', release],
      ['pointercancel', release],
    ] as const
    for (const [name, listener] of listeners) document.addEventListener(name, listener, true)
    return () => {
      window.clearTimeout(timer)
      for (const [name, listener] of listeners) document.removeEventListener(name, listener, true)
    }
  }, [])

  return useCallback((run) => {
    if (isDown.current) waiting.current = [...waiting.current, run]
    else run()
  }, [])
}
