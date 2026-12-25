/**
 * Who wrote the value that stands beside an empty number (decision 0030 §4), read from the history of its place. A
 * value that undoing has brought back as it was belongs to whoever wrote it before; any other value undoing has
 * written was worked out by the rules, whatever its row says. Where the history does not tell, it is a person's:
 * nothing is written over it.
 */
import type { JsonValue } from '@qualitek/definition'
import { sameValue } from './values.ts'

/** One change of one place of one record. */
export interface PastChange {
  readonly operation: string
  readonly old: JsonValue | null
  readonly now: JsonValue | null
  readonly byEngine: boolean
  readonly seq: number
}

/** All of them, in their order. */
export interface Past {
  readonly changes: readonly PastChange[]
  /** Operation -> the one it undid; the others are not named. */
  readonly reverts: ReadonlyMap<string, string>
}

export const NO_PAST: Past = { changes: [], reverts: new Map() }

const same = (a: JsonValue | null, b: JsonValue | null): boolean =>
  sameValue(a ?? undefined, b ?? undefined)

interface Walk {
  /** The changes that left the value as it is, the last one first. */
  readonly met: readonly PastChange[]
  /** `written`: the last of `met` wrote it. `worked_out`: undoing did. `begun`: nothing comes before. */
  readonly end: 'written' | 'worked_out' | 'begun' | 'broken'
}

function walk({ changes, reverts }: Past, value: JsonValue | null, before: number): Walk {
  const met: PastChange[] = []
  // each step goes to an earlier change, so this comes to an end
  for (let limit = before; ;) {
    const last = changes.findLast(({ seq }) => seq < limit)
    if (last === undefined) return { met, end: 'begun' }
    if (!same(last.now, value)) return { met, end: 'broken' }
    met.push(last)
    const undone = reverts.get(last.operation)
    if (undone === undefined) return { met, end: 'written' }
    const first = changes.find(({ operation }) => operation === undone)
    if (first === undefined || !same(first.old, value)) return { met, end: 'worked_out' }
    limit = first.seq
  }
}

/** Of a value that is the default of its field. `before`: as things stood when this change was made. */
export function writerOfDefault(
  past: Past,
  value: JsonValue,
  before: number = Infinity,
): 'default' | 'person' {
  const { met, end } = walk(past, value, before)
  if (end === 'worked_out') return 'default'
  return end === 'written' && met.at(-1)?.byEngine === true ? 'default' : 'person'
}

/**
 * Whether the value a person has written stands there since the operation, or since before it when the operation did
 * not write it (decision 0030 §6). False: somebody has written it again since, be it the same value.
 */
export function standsSince(
  past: Past,
  value: JsonValue | null,
  {
    operation,
    first,
    wrote,
  }: { readonly operation: string; readonly first: number; readonly wrote: boolean },
): boolean {
  const { met, end } = walk(past, value, Infinity)
  if (wrote) return met.some((one) => one.operation === operation)
  return end === 'begun' || met.some(({ seq }) => seq < first)
}
