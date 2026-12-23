import { useSyncExternalStore } from 'react'

/** As in grid-filters.css: below it the filters are behind one button. */
const SMALL = '(width < 700px)'

const query = (): MediaQueryList | null =>
  typeof window.matchMedia === 'function' ? window.matchMedia(SMALL) : null

function subscribe(onChange: () => void): () => void {
  const list = query()
  list?.addEventListener('change', onChange)
  return () => {
    list?.removeEventListener('change', onChange)
  }
}

export const useSmallScreen = (): boolean =>
  useSyncExternalStore(subscribe, () => query()?.matches === true)
