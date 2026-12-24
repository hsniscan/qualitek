import { remember, type PastedBefore } from './mapping.ts'

// How the parts of a worksheet were pasted, for its next part (decision 0027, section 5): in the memory of the tab
// alone, and only for the person who pasted them. No storage, no address, no log.

let last: { readonly person: string; readonly pastes: readonly PastedBefore[] } | null = null

const NONE: readonly PastedBefore[] = []

/** Somebody else at the same tab begins with nothing, and what was there is gone. */
export function pastesOf(person: string): readonly PastedBefore[] {
  if (last !== null && last.person !== person) last = null
  return last?.pastes ?? NONE
}

export function keepPaste(person: string, paste: PastedBefore): void {
  last = { person, pastes: remember(pastesOf(person), paste) }
}
