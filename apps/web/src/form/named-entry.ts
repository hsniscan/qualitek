import type { Entry } from './types.ts'

// What stands in a box that names records, companies or people: their ids, and what was typed there and is none of
// them yet. A half-typed number is never taken for a record.

const TYPED = '?'

export const entryOfNames = (ids: readonly string[], typed = ''): Entry =>
  typed.trim() === '' ? ids : [...ids, `${TYPED}${typed}`]

export function namesIn(entry: Entry | undefined): {
  readonly ids: readonly string[]
  readonly typed: string
} {
  const all = typeof entry === 'object' ? entry : []
  return {
    ids: all.filter((one) => !one.startsWith(TYPED)),
    typed: all.find((one) => one.startsWith(TYPED))?.slice(TYPED.length) ?? '',
  }
}
