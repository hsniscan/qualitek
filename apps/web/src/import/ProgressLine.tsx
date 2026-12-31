import { useEffect, useRef, useState, type ReactElement } from 'react'

const SAY_EVERY_MS = 5000

/** What a screen reader is told: at once, and then every five seconds at most. */
function useSaid(text: string): string {
  const [said, setSaid] = useState(text)
  const lastAt = useRef<number | null>(null)
  useEffect(() => {
    lastAt.current ??= Date.now()
    if (text === said) return undefined
    const timer = setTimeout(
      () => {
        lastAt.current = Date.now()
        setSaid(text)
      },
      Math.max(0, lastAt.current + SAY_EVERY_MS - Date.now()),
    )
    return () => {
      clearTimeout(timer)
    }
  }, [text, said])
  return said
}

export interface ProgressLineProps {
  readonly text: string
  readonly done: number
  /** Null: not known yet. */
  readonly total: number | null
}

export function ProgressLine({ text, done, total }: ProgressLineProps): ReactElement {
  const said = useSaid(text)
  const isKnown = total !== null && total > 0
  const share = isKnown ? Math.min(1, done / total) : 0
  return (
    <div className="import-progress">
      <p>{text}</p>
      <div
        role="progressbar"
        aria-label={said}
        {...(isKnown ? { 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': done } : {})}
        className={isKnown ? 'import-bar' : 'import-bar is-open'}
      >
        <span style={isKnown ? { width: `${String(share * 100)}%` } : undefined} />
      </div>
      <p role="status" className="visually-hidden">
        {said}
      </p>
    </div>
  )
}
