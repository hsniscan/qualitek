import type { Leftovers } from './leftovers.ts'

/** So long an answer is good for a table somebody comes back to. Others write too, and nobody here hears of that. */
const KEPT_MS = 60_000

/** What an answer hangs on: another `writes` says that records were written from this page since it was asked. */
export interface LeftAsked {
  readonly key: string
  readonly writes: number
}

/** What is known of the tables this person has just been on, for as long as they are signed in (session/write-desk.ts). */
export interface LeftKeeper {
  readonly of: (asked: LeftAsked) => Leftovers | null
  readonly keep: (asked: LeftAsked, left: Leftovers) => void
  readonly forget: () => void
}

export function createLeftKeeper(now: () => number = () => Date.now()): LeftKeeper {
  let kept: ReadonlyMap<
    string,
    { readonly writes: number; readonly at: number; readonly left: Leftovers }
  > = new Map()
  return {
    of: ({ key, writes }) => {
      const found = kept.get(key)
      return found?.writes === writes && now() - found.at < KEPT_MS ? found.left : null
    },
    keep: ({ key, writes }, left) => {
      const fresh = [...kept].filter(([, { at }]) => now() - at < KEPT_MS)
      kept = new Map([...fresh, [key, { writes, at: now(), left }]])
    },
    forget: () => {
      kept = new Map()
    },
  }
}
