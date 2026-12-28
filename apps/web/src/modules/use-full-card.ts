import { useSyncExternalStore } from 'react'

/** As in record-card.css: below it the menu, the narrowest table and the narrowest card do not stand side by side. */
const NARROW = '(width < 1206px)'

const query = (): MediaQueryList | null =>
  typeof window.matchMedia === 'function' ? window.matchMedia(NARROW) : null

function subscribe(onChange: () => void): () => void {
  const list = query()
  list?.addEventListener('change', onChange)
  return () => {
    list?.removeEventListener('change', onChange)
  }
}

/** Whether a card beside the table would leave that too little: then it has the whole screen. */
export const useFullCard = (): boolean =>
  useSyncExternalStore(subscribe, () => query()?.matches === true)
