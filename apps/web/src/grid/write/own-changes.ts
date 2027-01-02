import { plainOf, spotKey, type CellSpot } from './cell-spot.ts'
import type { PendingCell } from './pending.ts'

// The versions of a record that this person has made themselves (decision 0024, section 4). A list may be drawn that was
// read before their own write, and what is typed over it goes with the version of then: the server refuses it, and
// nobody else has changed anything. Only compared, never shown.

export interface OwnChange {
  readonly record: string
  /** Made by this write, over the one before: the server takes nothing over another version than the one it is told. */
  readonly version: number
  /** What was written, by the key of the spot; not what a rule has written with it. */
  readonly plains: ReadonlyMap<string, string>
}

const KEPT = 1000

export const withOwnChange = (all: readonly OwnChange[], change: OwnChange): readonly OwnChange[] =>
  [...all, change].slice(-KEPT)

export const plainsOf = (
  cells: readonly Pick<PendingCell, 'spot' | 'value'>[],
): OwnChange['plains'] => new Map(cells.map(({ spot, value }) => [spotKey(spot), plainOf(value)]))

/**
 * What this person has written since the version `from`; null: somebody else has made one of the versions up to `to`, or
 * nobody knows who has.
 */
export function ownSince(
  all: readonly OwnChange[],
  { record, from, to }: { readonly record: string; readonly from: number; readonly to: number },
): OwnChange['plains'] | null {
  const made = new Map(
    all
      .filter((one) => one.record === record && one.version > from && one.version <= to)
      .map((one) => [one.version, one.plains]),
  )
  if (made.size !== Math.max(0, to - from)) return null
  return new Map([...made].toSorted(([a], [b]) => a - b).flatMap(([, plains]) => [...plains]))
}

/** Whether what stands in the spot is what this person has written there last. */
export const isOwnThere = (
  own: OwnChange['plains'] | null,
  spot: CellSpot,
  plain: string,
): boolean => own?.get(spotKey(spot)) === plain

/** Whether this person has written something else there since that row was read: it says nothing of today. */
export const isWrittenSince = (
  all: readonly OwnChange[],
  { id, version }: { readonly id: string; readonly version: number },
  spot: CellSpot,
  plain: string,
): boolean => {
  const since = all
    .filter((one) => one.record === id && one.version > version && one.plains.has(spotKey(spot)))
    .toSorted((a, b) => a.version - b.version)
    .at(-1)
  return since !== undefined && since.plains.get(spotKey(spot)) !== plain
}
