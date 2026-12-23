import { useEffect } from 'react'
import type { PageVoice } from '../people/use-page-voice.ts'
import type { Arrival } from './use-setup.ts'

export interface ArrivalNotice {
  readonly arrival: Arrival | null
  /** What this page is there to say; the other one is for another page. */
  readonly kind: 'installed' | 'reverted'
  /** The page shows what was done: before that there is nothing to point at. */
  readonly ready: boolean
  readonly text: string
  /** The heading that takes the focus. */
  readonly focus: string
  /** It has been said, and is not said again on a later visit. */
  readonly onArrived: () => void
}

/** Says once what was done to the project, on the page that shows it. */
export function useArrivalNotice(voice: PageVoice, notice: ArrivalNotice): void {
  const { arrival, kind, ready, text, focus, onArrived } = notice
  const { say, focusOn } = voice
  const due = ready && arrival?.kind === kind
  useEffect(() => {
    if (!due) return
    say({ text, shown: true })
    focusOn(focus)
    onArrived()
  }, [due, text, focus, say, focusOn, onArrived])
}
