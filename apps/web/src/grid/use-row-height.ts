import { useSyncExternalStore } from 'react'

const MOUSE = 40
/** For whoever wants more rows on the screen. */
const DENSE = 32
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

export interface RowHeight {
  readonly rowHeight: number
  /** Whether low rows can be had here: not under a finger, nor where a row has two lines. */
  readonly canBeDense: boolean
}

/** As in decision 0015: 40 pixels, 44 where a finger does the pressing. */
export function useRowHeight(merged: boolean, dense: boolean): RowHeight {
  const isFinger = useSyncExternalStore(subscribe, () => query()?.matches === true)
  if (merged) return { rowHeight: TWO_LINES, canBeDense: false }
  if (isFinger) return { rowHeight: FINGER, canBeDense: false }
  return { rowHeight: dense ? DENSE : MOUSE, canBeDense: true }
}
