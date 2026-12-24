import type { ReadRecord } from '../../api/records-client.ts'
import { plainOf, type CellSpot } from './cell-spot.ts'
import type { Fate, HaltCode } from './fate.ts'
import { meanwhile, withRow, type KnownRows, type Meanwhile } from './known-rows.ts'
import { clashed, confirmed, failed, gone, listed } from './pending-fate.ts'
import { isLive, plainIn, type Pending, type Queue, type ReadRow } from './pending.ts'
import { pauseAfter } from './schedule.ts'

// All that the store of the writes knows, and what an answer changes in it (decision 0024, section 4).

/** A table something is typed into. */
export interface WriteView {
  readonly id: string
  /** The type of its records. */
  readonly type: string
  /** Its columns: what an answer is to show of a record. */
  readonly columns: readonly string[]
  /** Of the columns this person can write at all. */
  readonly spots: readonly CellSpot[]
}

/** What undoing it needs (6-4): one operation for each write. */
export interface SavedWrite {
  readonly operation: string
  readonly record: string
  readonly spots: readonly CellSpot[]
  readonly at: number
  /** When its answer came, counted with the questions of the lists: one asked for before may not have it. */
  readonly turn: number
}

export interface WriteWarning {
  readonly code: string
  readonly path: string
}

export interface WriteState {
  readonly queue: Queue
  readonly rows: KnownRows
  readonly views: ReadonlyMap<string, WriteView>
  /** By record: what others changed while this person was typing into it. */
  readonly meanwhile: ReadonlyMap<string, Meanwhile>
  /** By record, of its last write. */
  readonly warnings: ReadonlyMap<string, readonly WriteWarning[]>
  /** Records that this person sees no more, by their own write. */
  readonly closed: ReadonlySet<string>
  readonly saved: readonly SavedWrite[]
  readonly savedAt: number | null
  /** `left_over`: what waits is older than half a day; the person is asked. */
  readonly halted: HaltCode | 'left_over' | null
  /** Requests in a row that had no answer. */
  readonly silent: number
  readonly restUntil: number
}

export const NOTHING: WriteState = {
  ...{ queue: [], rows: new Map(), views: new Map(), meanwhile: new Map(), warnings: new Map() },
  ...{ closed: new Set(), saved: [], savedAt: null, halted: null, silent: 0, restUntil: 0 },
}

const KEPT_SAVED = 1000
const MOST_FAULTS = 5
const SECOND = 1000

const withEntry = <V>(map: ReadonlyMap<string, V>, key: string, value: V): ReadonlyMap<string, V> =>
  new Map([...map, [key, value]])

export const rowFrom = (record: Omit<ReadRow, 'view'>, view: string): ReadRow => ({
  ...{ id: record.id, version: record.version, key: record.key, values: record.values },
  ...{ closed: record.closed, view },
  ...(record.can === undefined ? {} : { can: record.can }),
})

/** `mine`: what this person has just written there; otherwise all that waits to be. */
export function read(
  state: WriteState,
  row: ReadRow,
  asked: number,
  mine?: readonly CellSpot[],
): WriteState {
  const before = state.rows.get(row.id)
  const rows = withRow(state.rows, { ...row, asked })
  const ofRecord = state.queue.filter(({ record }) => record === row.id)
  if (rows === state.rows || (ofRecord.length === 0 && mine === undefined))
    return { ...state, rows }
  const spots = mine ?? ofRecord.flatMap(({ cells }) => cells.map(({ spot }) => spot))
  const news = meanwhile(before, row, state.meanwhile.get(row.id), spots)
  return {
    ...{ ...state, rows },
    ...(news === undefined ? {} : { meanwhile: withEntry(state.meanwhile, row.id, news) }),
  }
}

export interface Answered {
  readonly now: number
  /** When it was sent, counted with the questions of the lists. */
  readonly turn: number
  /** When its answer came. */
  readonly end: number
}

function wrote(
  state: WriteState,
  one: Pending,
  { operationId, record, warnings }: Extract<Fate, { readonly is: 'wrote' }>['wrote'],
  { now, turn, end }: Answered,
): WriteState {
  const row = record === null ? null : rowFrom(record, one.view)
  const isAlone = row === null || row.version <= (one.request?.version ?? 0) + 1
  const spots = one.cells.map(({ spot }) => spot)
  // What somebody else has made of it since is news, also in the cell that was written.
  const mine = one.cells.flatMap(({ spot, value }) =>
    row !== null && plainIn(row, spot) === plainOf(value) ? [spot] : [],
  )
  const others = state.queue
    .filter((other) => other !== one && other.record === one.record)
    .flatMap(({ cells }) => cells.map(({ spot }) => spot))
  const seen =
    row === null
      ? state
      : isAlone
        ? { ...state, rows: withRow(state.rows, { ...row, asked: turn }) }
        : read(state, row, turn, [...mine, ...others])
  const queue = confirmed(state.queue, one, row)
  const done = { operation: operationId ?? '', record: one.record, spots, at: now, turn: end }
  return {
    ...{ ...seen, savedAt: now, silent: 0, restUntil: 0 },
    queue: row === null ? gone(queue, one.record, 'record_gone') : queue,
    closed: row === null ? new Set([...state.closed, one.record]) : state.closed,
    warnings: withEntry(state.warnings, one.record, warnings),
    saved: operationId === null ? state.saved : [...state.saved, done].slice(-KEPT_SAVED),
  }
}

function again(state: WriteState, one: Pending, isFault: boolean, now: number): WriteState {
  if (isFault && one.faults + 1 >= MOST_FAULTS) {
    const queue = listed(state.queue, one, { code: 'server_error' }, { isUnsure: true })
    return { ...state, queue, silent: 0 }
  }
  const notBefore = now + pauseAfter(one.tries + 1)
  const queue = failed(state.queue, one, { isFault, notBefore })
  if (isFault) return { ...state, queue, silent: 0 }
  const silent = state.silent + 1
  return { ...state, queue, silent, restUntil: now + pauseAfter(silent) }
}

const clash = (state: WriteState, one: Pending, now: ReadRecord, turn: number): WriteState => {
  const seen = read(state, rowFrom(now, one.view), turn)
  return { ...seen, queue: clashed(seen.queue, one), silent: 0 }
}

export function answered(
  state: WriteState,
  one: Pending,
  fate: Fate,
  { now, turn, end }: Answered,
): WriteState {
  switch (fate.is) {
    case 'wrote':
      return wrote(state, one, fate.wrote, { now, turn, end })
    case 'again':
      return again(state, one, fate.why === 'fault', now)
    case 'busy':
      return { ...state, silent: 0, restUntil: now + (fate.seconds ?? 1) * SECOND }
    case 'halt':
      return { ...state, halted: fate.code }
    case 'clash':
      return clash(state, one, fate.now, turn)
    case 'gone': {
      const queue =
        one.kind === 'create'
          ? listed(state.queue, one, { code: fate.code })
          : gone(state.queue, one.record, fate.code)
      return { ...state, queue, silent: 0 }
    }
    case 'refused':
      return { ...state, queue: listed(state.queue, one, fate.trouble), silent: 0 }
  }
}

const HALF_A_DAY = 12 * 60 * 60 * SECOND
/** The clock of a computer may have been set back. */
export const isLeftOver = ({ queue }: WriteState, now: number): boolean =>
  queue.some((one) => isLive(one) && Math.abs(now - one.at) > HALF_A_DAY)
