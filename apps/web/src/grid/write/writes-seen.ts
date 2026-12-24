import { spotKey, type CellSpot } from './cell-spot.ts'
import { knownIn, type Meanwhile } from './known-rows.ts'
import { heldUp } from './lookup.ts'
import { lastOf } from './pending-fate.ts'
import {
  isOnItsWay,
  isTold,
  plainIn,
  type Pending,
  type PendingCell,
  type ReadRow,
  type Trouble,
} from './pending.ts'
import type { SavedWrite, WriteState, WriteWarning } from './write-state.ts'

// What the table is told of the writes (decision 0024, section 4): what to draw over the rows that were
// read, and what the line under the table and the list of problems say.

export type SeenRow = Omit<ReadRow, 'view'>

/** What is drawn over the value that was read. */
export interface DrawnCell extends Pick<PendingCell, 'text' | 'value' | 'shown'> {
  /** The write, for `retry`, `insist` and `drop`. */
  readonly id: string
  /** `waiting`: there is no connection, or nothing goes at the moment. */
  readonly state: 'saving' | 'waiting' | 'refused' | 'asked'
  readonly since: number
  /** One of the list was taken: `text` is only what was typed to find it. */
  readonly isChosen?: true
  /** Of a write with several cells: this one is as it was when it was typed; another one was changed. */
  readonly isAsBefore?: true
  /** It waits for another cell of its row, which will not be saved by itself. */
  readonly isHeldUp?: true
  readonly trouble: Trouble | null
}

/** A write that was not saved and will not be by itself. */
export interface Problem extends Pick<Pending, 'id' | 'kind' | 'record' | 'view' | 'trouble'> {
  readonly cells: readonly (DrawnCell & { readonly spot: CellSpot })[]
}

export interface WritesSeen {
  /** Records into which something was typed that is not saved yet: of the others there is nothing to draw. */
  readonly unsettled: ReadonlySet<string>
  readonly cellAt: (record: string, spot: CellSpot) => DrawnCell | undefined
  /** The row as it is known now: an older answer does not undo what a write has shown. */
  readonly rowOf: <R extends SeenRow>(row: R, view: string) => R
  /** Whatever the table shows now: a row that a filter has taken away is still here. */
  readonly problems: readonly Problem[]
  /** Cells that wait to be saved; without those that wait for another cell to be put right. */
  readonly waiting: number
  readonly heldUp: number
  /** Cells that would be lost with the page; those of `problems` and the open one too. */
  readonly unsaved: number
  readonly isOffline: boolean
  readonly halted: WriteState['halted']
  readonly savedAt: number | null
  readonly saved: readonly SavedWrite[]
  readonly meanwhile: ReadonlyMap<string, Meanwhile>
  readonly warnings: ReadonlyMap<string, readonly WriteWarning[]>
  /** Records this person no longer sees, by what they wrote. */
  readonly closed: ReadonlySet<string>
  /** Writes of an earlier version of the page that could not be read. */
  readonly unreadable: number
}

function isAsBefore(
  { record, view, cells }: Pending,
  cell: PendingCell,
  { rows }: WriteState,
): boolean {
  if (cells.length < 2) return false
  const row = knownIn(rows, record, view)
  return row !== undefined && isTold(row, [cell]) && cell.bases.includes(plainIn(row, cell.spot))
}

const drawn = (
  one: Pending,
  cell: PendingCell,
  state: WriteState,
  held: ReadonlySet<string>,
): DrawnCell => {
  const { text, value, shown, look } = cell
  const { id, at, trouble, tries } = one
  const isHeldUp = held.has(id)
  const isHeld =
    isHeldUp || state.halted !== null || (state.silent > 0 && one.phase !== 'listed') || tries > 0
  const listedAs = trouble?.asks === undefined ? 'refused' : 'asked'
  return {
    ...{ id, text, trouble, since: at },
    ...(value === undefined ? {} : { value }),
    ...(shown === undefined ? {} : { shown }),
    ...(look?.isChosen === true ? { isChosen: true } : {}),
    ...(isHeldUp ? { isHeldUp } : {}),
    ...(isAsBefore(one, cell, state) ? { isAsBefore: true } : {}),
    state: one.phase === 'listed' ? listedAs : isHeld ? 'waiting' : 'saving',
  }
}

const cellsOf = (ones: readonly Pending[]): number =>
  ones.reduce((sum, { cells }) => sum + cells.length, 0)

export function seenOf(state: WriteState, unreadable: number): WritesSeen {
  const { queue, rows, halted, savedAt, saved, meanwhile, warnings, closed, silent } = state
  // Somebody else is signed in, or may be: what the first person typed is not theirs to read.
  const isOther = halted === 'person_changed' || halted === 'ended'
  const shown = isOther ? [] : queue
  const ofPhase = (phase: Pending['phase']): readonly Pending[] =>
    queue.filter((one) => one.phase === phase)
  const held = heldUp(queue)
  const waiting = cellsOf(queue.filter((one) => isOnItsWay(one) && !held.has(one.id)))
  const touched = ofPhase('box').filter(({ isTouched }) => isTouched === true)
  return {
    unsettled: new Set(shown.flatMap(({ phase, record }) => (phase === 'box' ? [] : [record]))),
    cellAt: (record, spot) => {
      const key = spotKey(spot)
      const one = lastOf(shown, record, key)
      const cell = one?.cells.find((other) => spotKey(other.spot) === key)
      return one === undefined || cell === undefined ? undefined : drawn(one, cell, state, held)
    },
    rowOf: (row, view) => {
      const known = knownIn(rows, row.id, view)
      if (isOther || known === undefined || known.version < row.version) return row
      const { version, values, closed: hidden, key, can } = known
      const now = { version, values, closed: hidden, ...(can === undefined ? {} : { can }) }
      return { ...row, ...now, key: key ?? row.key }
    },
    problems: shown
      .filter(({ phase }) => phase === 'listed')
      .map((one) => {
        const { id, kind, record, view, trouble, cells } = one
        const all = cells.map((cell) => ({ ...drawn(one, cell, state, held), spot: cell.spot }))
        return { id, kind, record, view, trouble, cells: all }
      }),
    ...{ waiting, heldUp: held.size },
    unsaved: waiting + held.size + cellsOf(ofPhase('listed')) + touched.length,
    isOffline: silent > 0,
    ...{ halted, savedAt, saved, warnings, closed, unreadable },
    meanwhile: isOther ? new Map() : meanwhile,
  }
}
