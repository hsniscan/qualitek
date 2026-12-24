/** Whoever has no mouse has pressed with a finger. */
export const isByFinger = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
