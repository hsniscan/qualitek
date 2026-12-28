import { vi } from 'vitest'

/** A window that wide, for what asks the browser of it: the one of jsdom has 1024 pixels, whatever is said to it. */
export function onScreen(width: number, isByFinger = false): void {
  vi.stubGlobal('matchMedia', (asked: string) => {
    const [, sign = '', edge = ''] = /\(width (<|>=) (\d+)px\)/.exec(asked) ?? []
    const isWide = width >= Number(edge)
    const matches =
      sign === '' ? asked === '(pointer: coarse)' && isByFinger : isWide === (sign === '>=')
    return Object.assign(new EventTarget(), { matches })
  })
}
/** There a card stands beside the table (modules/use-full-card.ts). */
export const WIDE = 1440
