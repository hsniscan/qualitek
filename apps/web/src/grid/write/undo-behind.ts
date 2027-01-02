import { valueAt, type CellSpot } from './cell-spot.ts'
import { newestVersion } from './known-rows.ts'
import { plainIn, type Near, type Pending, type PendingCell, type ReadRow } from './pending.ts'
import type { WriteState } from './write-state.ts'

// What waits behind an undoing, or was taken out of the queue and may come back: what it is compared with from now on
// (decision 0029, section 2).

/** The version that an undoing goes over, as far as it is known here: whichever table or card has read the newest row. */
export const versionBefore = (state: WriteState, { record }: Pick<Pending, 'record'>): number =>
  Math.max(
    newestVersion(state.rows, record, state.views),
    ...state.queue.filter((one) => one.record === record).map(({ version }) => version ?? 0),
    // After the rights have changed no row is known, but what they have written themselves is.
    ...state.own.filter((one) => one.record === record).map(({ version }) => version),
  )

/** What was typed behind an undoing, once it has its answer. `isExact`: nobody else has written meanwhile. */
function behind(
  one: Pending,
  row: ReadRow,
  { before, isExact }: { readonly before: number; readonly isExact: boolean },
): Pending {
  // Typed over an older row, what somebody else had made of it by then is still theirs.
  const isFromThen = isExact && one.version !== null && one.version >= before
  const standing = (spot: CellSpot): string | undefined =>
    valueAt(row.values, spot) === undefined ? undefined : plainIn(row, spot)
  const nearNow = (near: Near): Near => {
    const now = standing(near.spot)
    if (now === undefined) return near
    const isOurs = isFromThen || now === near.plain || near.also?.includes(now) === true
    return isOurs ? { spot: near.spot, plain: now } : near
  }
  // The values stay as they were: what somebody else has written meanwhile is asked about.
  const cellNow = (cell: PendingCell): PendingCell => {
    const now = standing(cell.spot)
    return now === undefined || !isFromThen || cell.bases.includes(now)
      ? cell
      : { ...cell, bases: [...cell.bases, now] }
  }
  return {
    ...{ ...one, near: one.near.map(nearNow), cells: one.cells.map(cellNow) },
    version: isFromThen ? Math.max(one.version, row.version) : one.version,
  }
}
/** Also what was taken out of the queue and may come back. */
export function settledBehind(
  state: WriteState,
  record: string,
  row: ReadRow,
  over: { readonly before: number; readonly isExact: boolean },
): WriteState {
  const now = (one: Pending): Pending =>
    one.record === record && one.kind !== 'revert' ? behind(one, row, over) : one
  return {
    ...state,
    queue: state.queue.map(now),
    steps: {
      ...state.steps,
      all: state.steps.all.map((step) =>
        step.left === undefined ? step : { ...step, left: now(step.left) },
      ),
    },
  }
}
