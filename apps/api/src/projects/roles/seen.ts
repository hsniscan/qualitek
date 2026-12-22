// What the person was shown before agreeing to a role change, in one word (decision 0014 §13): who
// has the role, whether each of them is active, and which invitations carry it. A number would not do:
// one person out and another in leaves it the same, and somebody nobody saw would be moved.
import { createHash } from 'node:crypto'
import type { Right } from '@qualitek/engine'
import type { Holders } from './holders.ts'

const SEEN = /^[0-9a-f]{64}$/

export const isSeen = (value: unknown): value is string =>
  typeof value === 'string' && SEEN.test(value)

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/**
 * `dropped`: what a copy leaves out because this person cannot give it. It follows from the roles of
 * the person, which can change while the window is open: then the copy is another one than was shown.
 */
export function seenOf({ members, invitations }: Holders, dropped: readonly Right[]): string {
  const shown = [
    members.map(({ id, active }) => `${id} ${active ? 'active' : 'inactive'}`).toSorted(byText),
    invitations.toSorted(byText),
    dropped.map((right) => Object.values(right).join(' ')).toSorted(byText),
  ]
  return createHash('sha256').update(JSON.stringify(shown)).digest('hex')
}
