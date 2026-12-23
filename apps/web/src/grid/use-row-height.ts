import { useSyncExternalStore } from 'react'

const MOUSE = 40
const FINGER = 44
/** Two lines: the record and where it is. */
const TWO_LINES = 56

const COARSE = '(pointer: coarse)'
const query = (): MediaQueryList | null =>
  typeof window.matchMedia === 'function' ? window.matchMedia(COARSE) : null

function subscribe(onChange: () => void): () => void {
  const media = query()
  media?.addEventListener('change', onChange)
  return () => {
    media?.removeEventListener('change', onChange)
  }
}

/** As in decision 0015: 40 pixels, 44 where a finger does the pressing. */
export function useRowHeight(merged: boolean): number {
  const isFinger = useSyncExternalStore(subscribe, () => query()?.matches === true)
  if (merged) return TWO_LINES
  return isFinger ? FINGER : MOUSE
}
