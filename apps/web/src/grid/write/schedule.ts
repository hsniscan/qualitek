import { isLive, isUnsureOpening, type Pending, type Queue } from './pending.ts'

// Which write may go now (decision 0024, section 4). Of a record one after the other; the server lets a
// person write three records at once, and another tab is to have room.

export const AT_ONCE = 2
/** After so many times without an answer another one is tried: what never is answered holds up nobody. */
const TRIES_IN_A_ROW = 4

const SECOND = 1000
export const pauseAfter = (tries: number): number =>
  [SECOND, 2 * SECOND, 4 * SECOND][tries - 1] ?? 15 * SECOND

/** It changes the number of its record, or takes that away or back: a new record may be given it right behind it. */
const changesKey = ({ kind, cells, revert }: Pending): boolean =>
  (kind === 'update' && cells.some(({ spot }) => spot.key === true)) ||
  revert?.isWhole === true ||
  revert?.brings.some(({ spot }) => spot.key === true) === true
const isRevert = ({ kind }: Pending): boolean => kind === 'revert'

export interface Traffic {
  /** On their way; one that was dropped meanwhile still is. */
  readonly inFlight: readonly Pending[]
  readonly atOnce: number
  readonly now: number
  /** Records in which something else is asked of the server: what is typed there goes after that. */
  readonly busy?: ReadonlySet<string>
}

export function nextToGo(
  queue: Queue,
  { inFlight, atOnce, now, busy }: Traffic,
): Pending | undefined {
  // While a number changes nothing else goes, wherever in the line it stands.
  if (inFlight.some(changesKey)) return undefined
  // The server counts undoings by themselves, one at a time: one that it lets wait holds up no other row.
  const [going, isReverting] = [inFlight.filter((one) => !isRevert(one)), inFlight.some(isRevert)]
  const isOneAlone = atOnce < AT_ONCE
  const isFull = isOneAlone ? inFlight.length >= atOnce : going.length >= atOnce
  if (isFull && (isReverting || isOneAlone)) return undefined
  const held = new Set(queue.filter(isUnsureOpening).map(({ record }) => record))
  const line = queue.filter((one) => isLive(one) && !held.has(one.record))
  const alone = line.findIndex(changesKey)
  // What is before it goes first, and by itself it goes; nothing overtakes it.
  if (alone === 0 && inFlight.length > 0) return undefined
  const upTo = alone === -1 ? line : line.slice(0, Math.max(alone, 1))
  const free = upTo.filter(
    (one, at) =>
      !inFlight.some(({ record }) => record === one.record) &&
      busy?.has(one.record) !== true &&
      one.notBefore <= now &&
      (isRevert(one)
        ? !isReverting && (one.revert?.operation ?? one.revert?.withdraws) != null
        : !isFull) &&
      !upTo.slice(0, at).some(({ record }) => record === one.record),
  )
  const turnOf = ({ tries }: Pending): number => Math.floor(tries / TRIES_IN_A_ROW)
  return free.toSorted((a, b) => turnOf(a) - turnOf(b))[0]
}
