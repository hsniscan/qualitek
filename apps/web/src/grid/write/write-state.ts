import type { ReadRecord } from '../../api/records-client.ts'
import type { Label } from '../types.ts'
import { plainOf, type CellSpot } from './cell-spot.ts'
import type { Fate, HaltCode } from './fate.ts'
import { withoutGiven } from './given.ts'
import {
  inTables,
  knownIn,
  meanwhile,
  withOwn,
  withRow,
  type KnownRows,
  type Meanwhile,
} from './known-rows.ts'
import { isDraft } from './drafts.ts'
import { cameApart } from './gone-cells.ts'
import {
  askedBy,
  askedCells,
  askedStep,
  overAsked,
  type AskedIn,
  type AskedNotice,
  type Waits,
} from './asked.ts'
import { askedOfText, clashed, confirmed, failed, gone, isUnsure, listed } from './pending-fate.ts'
import {
  isOnItsWay,
  plainIn,
  withoutNames,
  type Pending,
  type Queue,
  type ReadRow,
} from './pending.ts'
import { plainsOf, withOwnChange, type OwnChange } from './own-changes.ts'
import type { RefusalCode } from './refusal-text.ts'
import { toldOfPlaces, type PlaceNames } from './renamed-places.ts'
import type { Linking } from './sought.ts'
import { apartSteps, forgottenSteps, NO_STEPS, withLefts, type Steps } from './steps.ts'
import { forgottenNotice, type Notice } from './undo-notice.ts'
import { pauseAfter } from './schedule.ts'

// All that the store of the writes knows, and what an answer changes in it (decision 0024, section 4).

/** A table something is typed into, or the card of a record before one (view-id.ts). */
export interface WriteView {
  readonly id: string
  /** The type of its records. */
  readonly type: string
  /** Its columns: what an answer is to show of a record. */
  readonly columns: readonly string[]
  /** Of the columns this person can write at all. */
  readonly spots: readonly CellSpot[]
  /** By `spotKey`: what the places of its links are called (renamed-places.ts). Never read from the storage of the tab: by then they may not be. */
  readonly names?: Readonly<Record<string, Label>>
}

/** An operation of this person: a write, or the undoing of one. What a list was asked before may not have it. */
export interface SavedWrite {
  readonly operation: string
  readonly record: string
  /** Where it was done; left out of what a window did. */
  readonly view?: string
  readonly spots: readonly CellSpot[]
  readonly at: number
  /** When its answer came, counted with the questions of the lists: one asked for before may not have it. */
  readonly turn: number
  /** It has come back when its window had gone: a list of this table that was read before does not have it. */
  readonly isBackIn?: string
}

/** A row under the table that is a record by now: it stays where it was typed until the list is read again. */
export interface OpenedRow {
  readonly record: string
  readonly view: string
  /** Among the new rows. */
  readonly place: number
  /** When its answer came, counted with the questions of the lists: one that was asked for later has it. */
  readonly turn: number
  /** What was typed, of a record that this person does not see; otherwise it is among the rows that were read. */
  readonly cells: Pending['cells']
  /** Its links that give something to a new row (given.ts): the next one may begin with the same. */
  readonly gave?: Pending['cells']
  /** When this person had deleted it, and brought it back: a list that was asked for in between does not have it. */
  readonly away?: readonly { readonly from: number; readonly to: number }[]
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
  /** Records that this person sees no more, by their own write; since when, counted with the questions of the lists. */
  readonly closed: ReadonlyMap<string, number>
  /** Records that are in the bin, as far as this page knows; since when, counted with the questions of the lists. */
  readonly deleted: ReadonlyMap<string, number>
  readonly saved: readonly SavedWrite[]
  /** Which versions of the records are this person's own; also after the rights have changed. */
  readonly own: readonly OwnChange[]
  /** What can be undone and done again (steps.ts). */
  readonly steps: Steps
  /** What became of the last press on one of the two. */
  readonly notice: Notice | null
  readonly opened: readonly OpenedRow[]
  /** The record of the cell the person is in: a new row is opened once they have left it. */
  readonly standing: string | null
  readonly savedAt: number | null
  /**
   * `left_over`: what waits is older than half a day; the person is asked. `ended`: the store is over, for
   * good: it takes nothing more, whatever is asked of it.
   */
  readonly halted: HaltCode | 'left_over' | 'ended' | null
  /** Requests in a row that had no answer. */
  readonly silent: number
  /** Nothing goes before: the server said so, or there is no connection. */
  readonly restUntil: number
  /** When the rights changed, counted with the questions of the lists: what was asked before is not shown. */
  readonly forgottenAt: number
  /** Records that were chosen, by their ids, of which the server does not say what they are called. */
  readonly nameless: ReadonlySet<string>
  /** What became of a number that was looked up again for all who wait for it. */
  readonly linking: Linking | null
  /** Numbers this person has opened a record with that they do not see: nothing more is opened with them. */
  readonly unopened: ReadonlySet<string>
  /** How often a column was found to be gone of which nothing is listed: the table is to be read again all the same. */
  readonly outdated: number
  readonly names: PlaceNames
  /** By record: what waits for a yes by what was done here, or does not any more (asked.ts). */
  readonly asked: ReadonlyMap<string, AskedIn>
  /** By record: what waits for a yes as the page has read it. */
  readonly waiting: ReadonlyMap<string, readonly Waits[]>
  /** When something was asked for or taken back here last. */
  readonly askedAt: number
  readonly told: AskedNotice | null
}

export const NOTHING: WriteState = {
  ...{ queue: [], rows: new Map(), views: new Map(), meanwhile: new Map(), warnings: new Map() },
  ...{
    closed: new Map(),
    deleted: new Map(),
    saved: [],
    own: [],
    savedAt: null,
    halted: null,
    silent: 0,
    restUntil: 0,
  },
  ...{ forgottenAt: 0, nameless: new Set(), opened: [], standing: null },
  ...{ steps: NO_STEPS, notice: null, linking: null, unopened: new Set(), outdated: 0 },
  names: new Map(),
  ...{ asked: new Map(), waiting: new Map(), askedAt: 0, told: null },
}

const KEPT_SAVED = 1000
export const MOST_FAULTS = 5
const SECOND = 1000

const withEntry = <V>(map: ReadonlyMap<string, V>, key: string, value: V): ReadonlyMap<string, V> =>
  new Map([...map, [key, value]])

export const rowFrom = (record: Omit<ReadRow, 'view'>, view: string): ReadRow => ({
  ...{ id: record.id, version: record.version, key: record.key, values: record.values },
  ...{ closed: record.closed, view },
  ...(record.can === undefined ? {} : { can: record.can }),
  ...(record.texts === undefined ? {} : { texts: record.texts }),
  ...(record.doubts === undefined ? {} : { doubts: record.doubts }),
  ...(record.approved === undefined ? {} : { approved: record.approved }),
})

/** `mine`: what this person has just written there; otherwise all that waits to be. */
export function read(
  state: WriteState,
  row: ReadRow,
  asked: number,
  mine?: readonly CellSpot[],
): WriteState {
  const before = knownIn(state.rows, row.id, row.view)
  const rows = withRow(state.rows, { ...row, asked })
  const ofRecord = state.queue.filter(({ record }) => record === row.id)
  if (rows === state.rows || (ofRecord.length === 0 && mine === undefined))
    return { ...state, rows }
  const spots =
    mine ??
    ofRecord.flatMap(({ cells, revert }) =>
      [...cells, ...(revert?.brings ?? [])].map(({ spot }) => spot),
    )
  const news = meanwhile(before, row, state.meanwhile.get(row.id), spots)
  return {
    ...{ ...state, rows },
    ...(news === undefined ? {} : { meanwhile: withEntry(state.meanwhile, row.id, news) }),
  }
}

/** The rights or the definition changed: of what was read before, nothing is shown any more. */
export const forgotten = (state: WriteState, turn: number): WriteState => ({
  ...{ ...state, queue: state.queue.map(withoutNames), forgottenAt: turn },
  ...{ rows: new Map(), meanwhile: new Map(), warnings: new Map(), nameless: new Set() },
  ...{ opened: [], steps: forgottenSteps(state.steps), notice: forgottenNotice(state.notice) },
  ...{ linking: null, unopened: new Set() },
  ...{ asked: new Map(), waiting: new Map(), told: null },
})

/** What this person has written since `before` may be what a drawing gives: the next row asks for that again. */
export function withoutGivenBy(state: WriteState, before: WriteState['saved']): WriteState {
  if (state.saved === before) return state
  const known = new Set(before)
  const changed = new Set(state.saved.filter((one) => !known.has(one)).map(({ record }) => record))
  return {
    ...state,
    queue: state.queue.map((one) =>
      one.kind === 'create' ? { ...one, cells: withoutGiven(one.cells, changed) } : one,
    ),
    opened: state.opened.map((one) =>
      one.gave === undefined ? one : { ...one, gave: withoutGiven(one.gave, changed) },
    ),
  }
}

/** Nothing waits for a time any more. */
export const unpaused = (state: WriteState): WriteState => ({
  ...{ ...state, restUntil: 0 },
  queue: state.queue.map((one) => ({ ...one, notBefore: 0 })),
})

/** There was an answer: the connection is there, and only what the server asked for is still waited for. */
export const heard = (state: WriteState): WriteState => ({
  ...{ ...state, silent: 0 },
  restUntil: state.silent > 0 ? 0 : state.restUntil,
})

export interface Answered {
  readonly now: number
  /** When it was sent, counted with the questions of the lists. */
  readonly turn: number
  /** When its answer came. */
  readonly end: number
}

const ofRow = ({ record, view, draft }: Pending): Pick<OpenedRow, 'record' | 'view' | 'place'> => ({
  ...{ record, view, place: draft?.place ?? 0 },
})

function wrote(
  state: WriteState,
  one: Pending,
  answer: Extract<Fate, { readonly is: 'wrote' }>['wrote'],
  { now, turn, end }: Answered,
): WriteState {
  const { operationId, record, warnings } = answer
  const asked = askedCells(one, answer)
  const written = one.cells.filter((cell) => !asked.includes(cell))
  const row = record === null ? null : rowFrom(record, one.view)
  // Without an operation the record is as it was: the next version is somebody else's.
  const isOnlyAsked = operationId === null && (asked.length > 0 || one.isOverAsked === true)
  const made = isOnlyAsked ? 0 : 1
  const isAlone = row === null || row.version <= (one.request?.version ?? 0) + made
  const spots = written.map(({ spot }) => spot)
  // What somebody else has made of it since is news, also in the cell that was written.
  const mine = written.flatMap(({ spot, value }) =>
    row !== null && plainIn(row, spot) === plainOf(value) ? [spot] : [],
  )
  const others = state.queue
    .filter((other) => other !== one && other.record === one.record)
    .flatMap(({ cells }) => cells.map(({ spot }) => spot))
  const isOld = turn < state.forgottenAt
  const own =
    row === null
      ? state
      : isOld
        ? { ...state, rows: withOwn(state.rows, { ...row, asked: turn }, spots) }
        : isAlone
          ? { ...state, rows: withRow(state.rows, { ...row, asked: turn }) }
          : read(state, row, turn, [...mine, ...others])
  const over = one.request?.version ?? 0
  const seen =
    row === null ? own : { ...own, rows: inTables(own.rows, { row, over, turn, end }, state.views) }
  const settled = (all: Queue): Queue =>
    overAsked(confirmed(all, one, row, { asked, made }), one, asked)
  const queue = settled(state.queue)
  const gave = one.cells.filter(({ spot }) => spot.gives !== undefined)
  const opened = isDraft(one)
    ? [
        {
          ...{ ...ofRow(one), turn: end, cells: row === null ? one.cells : [] },
          ...(gave.length === 0 ? {} : { gave }),
        },
      ]
    : []
  const done = {
    ...{ operation: operationId ?? '', record: one.record, view: one.view },
    ...{ spots, at: now, turn: end },
  }
  const next = {
    ...{ ...heard(seen), savedAt: isOnlyAsked ? state.savedAt : now },
    queue: row === null ? gone(queue, one.record, 'record_gone') : queue,
    closed: row === null ? withEntry(state.closed, one.record, end) : state.closed,
    warnings: isOld ? state.warnings : withEntry(state.warnings, one.record, warnings),
    opened: [...state.opened, ...(isOld ? [] : opened)].slice(-KEPT_SAVED),
    saved: operationId === null ? state.saved : [...state.saved, done].slice(-KEPT_SAVED),
    own:
      operationId === null
        ? state.own
        : withOwnChange(state.own, {
            ...{ record: one.record, version: over + 1 },
            plains: plainsOf(written),
          }),
    steps: withLefts(askedStep(state.steps, one, answer), one, settled),
  }
  return isOld ? next : askedBy(next, one, answer, end)
}

export function again(state: WriteState, one: Pending, isFault: boolean, now: number): WriteState {
  if (isFault && one.faults + 1 >= MOST_FAULTS) {
    const queue = listed(state.queue, one, { code: 'server_error' }, { isUnsure: true })
    return { ...heard(state), queue }
  }
  const notBefore = now + pauseAfter(one.tries + 1)
  const queue = failed(state.queue, one, { isFault, notBefore })
  if (isFault) return { ...heard(state), queue }
  const silent = state.silent + 1
  const restUntil = Math.max(state.restUntil, now + pauseAfter(silent))
  return { ...state, queue, silent, restUntil }
}

/** What the question says of the cell, and what "mine" is written over, is of this row, whichever view asks it. */
function clash(
  state: WriteState,
  one: Pending,
  now: ReadRecord,
  { turn, end }: Pick<Answered, 'turn' | 'end'>,
): WriteState {
  if (turn < state.forgottenAt) return { ...heard(state), queue: clashed(state.queue, one, false) }
  const row = rowFrom(now, one.view)
  const seen = read(state, row, turn)
  // Somebody else wrote it: of the rest of the row the others know nothing newer.
  const told = { row, over: row.version, turn, end }
  const rows = inTables(seen.rows, told, seen.views)
  return { ...heard({ ...seen, rows }), queue: clashed(seen.queue, one, true) }
}

/** The server says itself when to come back; never at once. */
export function busy(state: WriteState, seconds: number | null, now: number): WriteState {
  const next = heard(state)
  const until = now + Math.max(1, seconds ?? 1) * SECOND
  return { ...next, restUntil: Math.max(next.restUntil, until) }
}

/** Of a new row nothing can be gone: it was never there. */
const codeOf = (one: Pending, code: RefusalCode): RefusalCode =>
  isDraft(one) && code === 'record_gone' ? 'forbidden' : code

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
      return busy(state, fate.seconds, now)
    case 'halt':
      return { ...state, halted: fate.code }
    case 'clash':
      return clash(state, one, fate.now, { turn, end })
    case 'gone': {
      const queue =
        one.kind === 'create'
          ? listed(state.queue, one, { code: codeOf(one, fate.code) }, { isUnsure: isUnsure(one) })
          : gone(state.queue, one.record, fate.code)
      return { ...heard(state), queue }
    }
    case 'refused': {
      const trouble = askedOfText(
        one,
        fate.trouble,
        knownIn(state.rows, one.record, one.view) ?? null,
      )
      const known = {
        names: state.names,
        typeOf: (view: string) => state.views.get(view)?.type,
      }
      const renamed = toldOfPlaces(state.queue, one, trouble, known)
      if (renamed !== null) {
        const { queue, names, apart } = renamed
        const asked = (all: Queue): Queue => toldOfPlaces(all, one, trouble, known)?.queue ?? all
        return {
          ...{ ...heard(state), names },
          queue: turn < state.forgottenAt ? queue.map(withoutNames) : queue,
          steps: withLefts(apartSteps(state.steps, one, apart), one, asked),
          // The table is to be read again: until then nobody knows what the place is called.
          outdated: state.outdated + 1,
        }
      }
      const parted = cameApart(state.queue, one, trouble)
      const refused = (all: Queue): Queue =>
        cameApart(all, one, trouble)?.queue ?? listed(all, one, trouble)
      const queue = parted?.queue ?? listed(state.queue, one, trouble)
      const isOld = turn < state.forgottenAt
      const isSilent = parted?.apart.length === 0
      return {
        ...{ ...heard(state), queue: isOld ? queue.map(withoutNames) : queue },
        steps: withLefts(apartSteps(state.steps, one, parted?.apart ?? []), one, refused),
        outdated: state.outdated + (isSilent ? 1 : 0),
      }
    }
  }
}

const HALF_A_DAY = 12 * 60 * 60 * SECOND
/** The clock of a computer may have been set back. */
export const isLeftOver = ({ queue }: WriteState, now: number): boolean =>
  queue.some((one) => isOnItsWay(one) && Math.abs(now - one.at) > HALF_A_DAY)
