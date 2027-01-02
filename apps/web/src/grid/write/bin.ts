import type { CellSpot } from './cell-spot.ts'
import { inTables, knownIn, withRow } from './known-rows.ts'
import { gone } from './pending-fate.ts'
import type { Pending, ReadRow } from './pending.ts'
import { movedStep, withoutStep } from './steps.ts'
import { settledBehind, versionBefore } from './undo-behind.ts'
import { UNDER_WAY } from './undo-codes.ts'
import { forgottenNotice, movedNotice, type Notice } from './undo-notice.ts'
import { read, rowFrom, type Answered, type SavedWrite, type WriteState } from './write-state.ts'

// A record goes into the bin and comes out of it (decision 0023, NK-3; decision 0029, section 3): by an undoing, whose
// answer is read in undo-opening.ts, or from a window, which asks the server itself and then says here what came of it.
// What was typed into it is listed and never lost. Plain data and functions.

type InTable = Pick<Pending, 'record' | 'view'>

const withoutOne = (deleted: WriteState['deleted'], record: string): WriteState['deleted'] =>
  new Map([...deleted].filter(([id]) => id !== record))

/** It is deleted, by this person or, as the server says, by somebody else. */
export const withDeleted = (state: WriteState, record: string, turn: number): WriteState => ({
  ...state,
  deleted: new Map([...state.deleted, [record, turn]]),
})

/**
 * What was typed into it since is listed, and not lost; behind the press that brings it back it goes on waiting. `by`:
 * the undoing it was deleted with.
 */
export function intoBin(state: WriteState, record: string, end: number, by?: Pending): WriteState {
  const back = state.queue.find(
    (other) => other.id !== by?.id && other.record === record && other.revert?.isWhole === true,
  )
  return {
    ...withDeleted(state, record, end),
    queue: gone(state.queue, record, 'record_gone', back),
  }
}

/** Among the rows under the list, where the list was read while it was deleted. */
function withReturn(state: WriteState, { record, view }: InTable, end: number): WriteState {
  const from = state.deleted.get(record)
  if (from === undefined) return state
  const own = state.opened.find((one) => one.record === record && one.view === view)
  const last = Math.max(0, ...state.opened.map(({ place }) => place))
  const now = own ?? { record, view, place: last + 1, turn: 0, cells: [] }
  const away = [...(now.away ?? []), { from, to: end }]
  return {
    ...{ ...state, deleted: withoutOne(state.deleted, record) },
    opened:
      own === undefined
        ? [...state.opened, { ...now, away }]
        : state.opened.map((other) => (other === own ? { ...own, away } : other)),
  }
}

/**
 * `row`: null: they do not see it any more. `over`: the version it had for this person when that was asked for; 0: they
 * had seen none.
 */
export function outOfBin(
  state: WriteState,
  one: InTable,
  row: ReadRow | null,
  { turn, end, over }: Omit<Answered, 'now'> & { readonly over: number },
): WriteState {
  const { record } = one
  if (row === null)
    return {
      ...state,
      deleted: withoutOne(state.deleted, record),
      closed: new Map([...state.closed, [record, end]]),
    }
  // It went and came, and nothing else: nobody has written into it since this person has seen it.
  const isExact = over > 0 && row.version <= over + 2
  // Then a list that was read before this answer has only shown the same: what was typed before that is no older.
  const before = isExact ? over : versionBefore(state, one)
  const known = settledBehind(state, record, row, { before, isExact })
  // Read before the rights changed: the list that is read since says what is in it.
  if (turn < state.forgottenAt) return { ...known, deleted: withoutOne(known.deleted, record) }
  const seen = isExact
    ? { ...known, rows: withRow(known.rows, { ...row, asked: turn }) }
    : read(known, row, turn)
  // Where somebody else has written since, another table has not seen what: it stays at its own version.
  const passed = isExact ? before : row.version
  const rows = inTables(seen.rows, { row, over: passed, turn, end }, state.views)
  return withReturn({ ...seen, rows }, one, end)
}

/** What a window has done with a record. */
export interface Moved extends InTable {
  /** Null: the window was closed before anybody knew whether it was done. */
  readonly operation: string | null
  /** What the record is called, for one that no table has shown. */
  readonly name?: string | undefined
  /** The same in all that is said of one request: what is said last holds, and it is one step. */
  readonly request?: string | undefined
}
/**
 * A deletion that had no answer, and the record was looked for: it was `gone`, or `there`, and may still go; or the page
 * was left before the answer: it is `under_way`.
 */
export type Found = 'gone' | 'there' | 'under_way'
export interface Removed extends Moved {
  readonly found?: Found | undefined
}
/**
 * A return that had no answer, and the record was looked for: it was still `in_bin`, and may yet come; or nobody waits
 * for its answer in the window any more: it is `under_way`.
 */
export type Awaited = 'in_bin' | 'under_way'
export interface Returned extends Moved, Several {
  readonly found?: Awaited | undefined
}
/** So many from one window did not come back, or perhaps did not: this is the last of them, and says so of all. */
export interface Several {
  readonly many?: number | undefined
}
/** It is `there` already, by somebody else; or what this person has asked for before has brought it back: it is `own`. */
export type There = 'there' | 'own'
export type MovedAt = Answered & { readonly id: string }

const FOUND = {
  ...({ gone: 'gone_before', there: 'still_there' } as const),
  ...({ in_bin: 'still_in_bin' } as const),
}
type Told = Moved & Several & { readonly found?: Found | Awaited | undefined }

/** What the line under the table says of it. */
const noticeOf = (
  { record, view, operation, name, found, many }: Told,
  { id, turn }: MovedAt,
  did: 'deletion' | 'return',
  { forgottenAt }: WriteState,
  isThere: boolean,
): Notice | null => {
  const called = name === undefined ? {} : { name }
  const unsure =
    found === undefined
      ? (`${did}_unsure` as const)
      : found === 'under_way'
        ? UNDER_WAY[did]
        : FOUND[found]
  const code = operation === null && !isThere ? unsure : undefined
  const notice = movedNotice({ ...{ id, view, record, many }, ...called }, did, code)
  return turn < forgottenAt ? forgottenNotice(notice) : notice
}

/** Its window has gone before the answer. */
const isAwaited = ({ steps }: WriteState, { request }: Pick<Moved, 'request'>): boolean =>
  steps.all.some(({ id, isUnderWay }) => id === request && isUnderWay === true)

/** The rows, the lists and the rules of the table have to hear of it; also when it is only possible. */
const told = (
  state: WriteState,
  moved: Told,
  at: MovedAt,
  did: 'deletion' | 'return',
  /** It was brought back, and seen: only by which operation is not known. */
  isThere = false,
  /** It is there for them to see, and its window has gone before that was known. */
  isLate = false,
): Pick<WriteState, 'saved' | 'savedAt' | 'notice'> => {
  const [{ record, operation }, { now, end }] = [moved, at]
  const spots: readonly CellSpot[] = []
  const saved: SavedWrite = {
    ...{ operation: operation ?? '', record, spots, at: now, turn: end },
    ...(isLate ? { isBackIn: moved.view } : {}),
  }
  return {
    ...{ saved: [...state.saved, saved], notice: noticeOf(moved, at, did, state, isThere) },
    savedAt: operation === null ? state.savedAt : now,
  }
}
/** Its name is one of those that are not shown any more once the rights have changed. */
const nameNow = (state: WriteState, { name }: Moved, { turn }: MovedAt): string | undefined =>
  turn < state.forgottenAt ? undefined : name

/** The person was asked, and the record was deleted. */
export function removed(state: WriteState, moved: Removed, at: MovedAt): WriteState {
  const { record, view, operation, request, found } = moved
  const isGone = operation !== null || found === 'gone'
  const binned = isGone ? intoBin(state, record, at.end) : state
  return {
    ...{ ...binned, ...told(state, moved, at, 'deletion') },
    warnings: isGone
      ? new Map([...state.warnings].filter(([id]) => id !== record))
      : state.warnings,
    steps: movedStep(binned.steps, {
      ...{ id: request ?? at.id, view, record, operation, did: 'deletion' },
      isUnderWay: found === 'under_way',
      name: nameNow(state, moved, at),
    }),
  }
}

/**
 * It was not deleted, and nobody was there any more to read why: that is said, and there is nothing to be undone.
 */
export function notRemoved(state: WriteState, moved: Moved, { id, turn }: MovedAt): WriteState {
  const { record, view, name, request } = moved
  const asked = { ...{ id, view, record }, ...(name === undefined ? {} : { name }) }
  const notice = movedNotice(asked, 'deletion', 'not_deleted')
  return {
    ...{ ...state, steps: withoutStep(state.steps, request) },
    notice: turn < state.forgottenAt ? forgottenNotice(notice) : notice,
  }
}

/**
 * The server says so of what somebody else has done, or this person before; also of one that is closed to them. The
 * lists and the rules of the table have to hear of it as well. `asked`: a window that was to delete it has found that out,
 * and says so under its table.
 */
export function foundDeleted(
  state: WriteState,
  record: string,
  { now, end }: Pick<Answered, 'now' | 'end'>,
  asked?: Pick<Notice, 'id' | 'view' | 'name'> & Pick<Moved, 'request'>,
): WriteState {
  const heard: SavedWrite = { operation: '', record, spots: [], at: now, turn: end }
  const notice =
    asked === undefined
      ? {}
      : { notice: movedNotice({ ...asked, record }, 'deletion', 'gone_before') }
  const steps = withoutStep(state.steps, asked?.request)
  return { ...intoBin({ ...state, steps }, record, end), saved: [...state.saved, heard], ...notice }
}

/**
 * They have left the window before the answer, and it did not come back, or was there already: that is said, and is
 * nothing this request has done.
 */
export const notReturned = (
  state: WriteState,
  moved: Omit<Moved, 'operation'> & Several & { readonly found?: There | undefined },
  { id, turn, now, end }: MovedAt,
): WriteState => {
  const { record, view, name, request, found, many } = moved
  const asked = { id, view, record, many, ...(name === undefined ? {} : { name }) }
  const code =
    found === undefined ? 'not_returned' : found === 'there' ? 'returned_before' : undefined
  const notice = movedNotice(asked, 'return', code)
  const heard: SavedWrite = {
    ...{ operation: '', record, spots: [], at: now, turn: end },
    isBackIn: view,
  }
  return {
    ...{ ...state, steps: withoutStep(state.steps, request) },
    saved: found === 'there' ? [...state.saved, heard] : state.saved,
    notice: turn < state.forgottenAt ? forgottenNotice(notice) : notice,
  }
}

/** It was brought back from the list of what is deleted, whoever had deleted it. `row`: as the answer has it. */
export function restored(
  state: WriteState,
  { row, ...moved }: Returned & { readonly row: Omit<ReadRow, 'view'> | null },
  at: MovedAt,
): WriteState {
  const { record, view, operation, request } = moved
  const now = row === null ? null : rowFrom(row, view)
  // A list that was read since, of whichever table, may have had what somebody else has written then.
  const isOlder = [...state.views.keys()].every(
    (id) => (knownIn(state.rows, record, id)?.asked ?? 0) <= at.turn,
  )
  const over = isOlder ? versionBefore(state, moved) : 0
  const isThere = operation === null && row !== null
  const isBack = operation !== null || isThere
  const isLate = isBack && row !== null && isAwaited(state, moved)
  const back = isBack ? outOfBin(state, moved, now, { ...at, over }) : state
  return {
    ...{ ...back, ...told(state, moved, at, 'return', isThere, isLate) },
    steps: movedStep(back.steps, {
      ...{
        id: request ?? at.id,
        view,
        record,
        operation,
        did: 'return',
        canDelete: row?.can?.delete,
        isBack: isThere,
        isUnderWay: moved.found === 'under_way',
      },
      name: nameNow(state, moved, at),
    }),
  }
}
