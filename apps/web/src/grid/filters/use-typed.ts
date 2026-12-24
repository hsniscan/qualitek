import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

/** How long somebody has to stop typing before the table is asked (decision 0021, section 3). */
export const TYPING_MS = 300

export interface Typed {
  readonly text: string
  readonly onType: (text: string) => void
  /** Does not wait: Enter was pressed, or the box is left. */
  readonly finish: () => void
}

/**
 * A box that is typed into: what stands in it is there at once, and is told after a pause, without the
 * spaces at its ends. `value`: what was told last; when it becomes something else (the filters were
 * cleared), so does the box. `clearings`: another number when everything was cleared; then what is typed
 * and not told yet goes as well.
 */
export function useTyped(value: string, onChange: (text: string) => void, clearings = 0): Typed {
  const [text, setText] = useState(value)
  const [told, setTold] = useState(value)
  const [clearedAt, setClearedAt] = useState(clearings)
  const waiting = useRef<{ readonly text: string; readonly timer: number } | null>(null)
  const latest = useRef({ value, onChange })
  useEffect(() => {
    latest.current = { value, onChange }
  }, [value, onChange])

  if (value !== told || clearings !== clearedAt) {
    setClearedAt(clearings)
    setTold(value)
    setText(value)
  }

  useLayoutEffect(() => {
    if (waiting.current !== null) window.clearTimeout(waiting.current.timer)
    waiting.current = null
  }, [clearings])

  const finish = useCallback((): void => {
    const last = waiting.current
    if (last === null) return
    window.clearTimeout(last.timer)
    waiting.current = null
    const next = last.text.trim()
    if (next === latest.current.value) return
    // The value that comes back is this one, and what was typed since stays.
    setTold(next)
    latest.current.onChange(next)
  }, [])
  const onType = useCallback(
    (next: string): void => {
      setText(next)
      if (waiting.current !== null) window.clearTimeout(waiting.current.timer)
      waiting.current = { text: next, timer: window.setTimeout(finish, TYPING_MS) }
    },
    [finish],
  )
  useEffect(() => finish, [finish])
  return { text, onType, finish }
}
