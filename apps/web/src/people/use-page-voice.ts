import { useCallback, useEffect, useMemo, useState } from 'react'

// What a people page does after an action besides showing the new list: a short announcement and a
// place for the focus. The button that was pressed is often gone by then, with its row.

export interface Said {
  readonly text: string
  /** Also for the eye; without it only screen readers get the sentence. */
  readonly shown: boolean
  /** The member or party it is about: its row shows it too, for the row may be far down. */
  readonly at?: string
}

export interface PageVoice {
  readonly said: Said | null
  readonly say: (said: Said | null) => void
  /**
   * Focus to the first of these elements that is on the page once it has been drawn; not away from
   * a field someone is typing in while the answer to something else arrives.
   */
  readonly focusOn: (...ids: readonly string[]) => void
}

/** Someone is in a field: an answer to something else must not take the cursor away. */
export const isTyping = (): boolean =>
  document.activeElement?.matches('input, select, textarea') === true

export function usePageVoice(): PageVoice {
  const [said, say] = useState<Said | null>(null)
  const [wanted, setWanted] = useState<{ readonly ids: readonly string[] } | null>(null)

  useEffect(() => {
    if (wanted === null || isTyping()) return
    const target = wanted.ids
      .map((id) => document.getElementById(id))
      .find((element) => element !== null)
    target?.focus()
  }, [wanted])

  const focusOn = useCallback((...ids: readonly string[]) => {
    setWanted({ ids })
  }, [])

  return useMemo(() => ({ said, say, focusOn }), [said, focusOn])
}
