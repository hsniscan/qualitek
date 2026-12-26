import type { CellSpot } from './cell-spot.ts'
import { inTables, knownIn, withRow } from './known-rows.ts'
import { gone } from './pending-fate.ts'
import type { Pending, ReadRow } from './pending.ts'
import { movedStep, withoutStep } from './steps.ts'
import { settledBehind, versionBefore } from './undo-behind.ts'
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
  const before = versionBefore(state, one)
  // It went and came, and nothing else: nobody has written into it since this person has seen it.
  const isExact = over > 0 && row.version <= over + 2
  const known = settledBehind(state, record, row, { before, isExact })
  // Read before the rights changed: the list that is read since says what is in it.
  if (turn < state.forgottenAt) return { ...known, deleted: withoutOne(known.deleted, record) }
  const seen = isExact
    ? { ...known, rows: withRow(known.rows, { ...row, asked: turn }) }
    : read(known, row, turn)
  const rows = inTables(seen.rows, { row, over: before, turn, end }, state.views)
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
/** A deletion that had no answer, and the record was looked for: it was `gone`, or `there`, and may still go. */
export type Found = 'gone' | 'there'
export interface Removed extends Moved {
  readonly found?: Found | undefined
}
/**
 * A return that had no answer, and the record was looked for: it was still `in_bin`, and may yet come; or nobody waits
 * for its answer in the window any more: it is `under_way`.
 */
export type Awaited = 'in_bin' | 'under_way'
export interface Returned extends Moved {
  readonly found?: Awaited | undefined
}
export type MovedAt = Answered & { readonly id: string }

const FOUND = {
  ...({ gone: 'gone_before', there: 'still_there' } as const),
  ...({ in_bin: 'still_in_bin', under_way: 'returning' } as const),
}
type Told = Moved & { readonly found?: Found | Awaited | undefined }

/** What the line under the table says of it. */
const noticeOf = (
  { record, view, operation, name, found }: Told,
  { id, turn }: MovedAt,
  did: 'deletion' | 'return',
  { forgottenAt }: WriteState,
  isThere: boolean,
): Notice | null => {
  const called = name === undefined ? {} : { name }
  const unsure = found === undefined ? (`${did}_unsure` as const) : FOUND[found]
  const code = operation === null && !isThere ? unsure : undefined
  const notice = movedNotice({ ...{ id, view, record }, ...called }, did, code)
  return turn < forgottenAt ? forgottenNotice(notice) : notice
}

/** The rows, the lists and the rules of the table have to hear of it; also when it is only possible. */
const told = (
  state: WriteState,
  moved: Told,
  at: MovedAt,
  did: 'deletion' | 'return',
  /** It was brought back, and seen: only by which operation is not known. */
  isThere = false,
): Pick<WriteState, 'saved' | 'savedAt' | 'notice'> => {
  const [{ record, operation }, { now, end }] = [moved, at]
  const spots: readonly CellSpot[] = []
  const saved: SavedWrite = { operation: operation ?? '', record, spots, at: now, turn: end }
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
 * They have left the window before the answer, and it did not come back, or was `there` already: that is said, and is
 * nothing they have done.
 */
export const notReturned = (
  state: WriteState,
  moved: Omit<Moved, 'operation'> & { readonly found?: 'there' | undefined },
  { id, turn }: Pick<MovedAt, 'id' | 'turn'>,
): WriteState => {
  const { record, view, name, request, found } = moved
  const asked = { id, view, record, ...(name === undefined ? {} : { name }) }
  const code = found === undefined ? 'not_returned' : 'returned_before'
  const notice = movedNotice(asked, 'return', code)
  return {
    ...{ ...state, steps: withoutStep(state.steps, request) },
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
  // A list that was read since may have had what somebody else has written then.
  const isOlder = (knownIn(state.rows, record, view)?.asked ?? 0) <= at.turn
  const over = isOlder ? versionBefore(state, moved) : 0
  const isThere = operation === null && row !== null
  const isBack = operation !== null || isThere
  const back = isBack ? outOfBin(state, moved, now, { ...at, over }) : state
  return {
    ...{ ...back, ...told(state, moved, at, 'return', isThere) },
    steps: movedStep(back.steps, {
      ...{
        id: request ?? at.id,
        view,
        record,
        operation,
        did: 'return',
        canDelete: row?.can?.delete,
        isBack: isThere,
      },
      name: nameNow(state, moved, at),
    }),
  }
}
