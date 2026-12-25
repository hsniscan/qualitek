import type { RevertedOperation } from '../../api/records-client.ts'
import type { CellSpot } from './cell-spot.ts'
import { inTables, withRow } from './known-rows.ts'
import { gone } from './pending-fate.ts'
import type { Pending, ReadRow } from './pending.ts'
import { bare, withoutRedo, type Press, type Step } from './steps.ts'
import { codeFrom, UNDO_SKIPS } from './undo-codes.ts'
import { forgottenNotice, type Notice, type NoticeCell } from './undo-notice.ts'
import { fallen, noticeOf, workedThrough } from './undo-press.ts'
import { settledBehind, versionBefore } from './undo-behind.ts'
import { heard, read, rowFrom, type Answered, type WriteState } from './write-state.ts'

// What the answer means when the opening of a record was undone, or done again (decision 0029, section 3): the record is
// in the bin, or it is back. All of it or nothing; only a link to what was deleted meanwhile does not come back.

const withoutOne = (deleted: WriteState['deleted'], record: string): WriteState['deleted'] =>
  new Map([...deleted].filter(([id]) => id !== record))

/** It is deleted, by this person or, as the server says, by somebody else. */
const withDeleted = (state: WriteState, record: string, turn: number): WriteState => ({
  ...state,
  deleted: new Map([...state.deleted, [record, turn]]),
})

/** What was typed into it since is listed, and not lost; behind the press that brings it back it goes on waiting. */
function deleted(state: WriteState, one: Pending, end: number): WriteState {
  const { record } = one
  const back = state.queue.find(
    (other) => other.id !== one.id && other.record === record && other.revert?.isWhole === true,
  )
  return {
    ...withDeleted(state, record, end),
    queue: gone(state.queue, record, 'record_gone', back),
  }
}

/** Among the rows under the list, where the list was read while it was deleted. */
function withReturn(state: WriteState, { record, view }: Pending, end: number): WriteState {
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

function back(
  state: WriteState,
  one: Pending,
  row: ReadRow | null,
  { turn, end }: Answered,
): WriteState {
  if (row === null)
    return {
      ...state,
      deleted: withoutOne(state.deleted, one.record),
      closed: new Set([...state.closed, one.record]),
    }
  const before = versionBefore(state, one)
  // Nobody has written into it while it was deleted: all that stands there now is this person's own.
  const known = settledBehind(state, one.record, row, { before, isExact: true })
  // Read before the rights changed: the list that is read since says what is in it.
  if (turn < state.forgottenAt) return { ...known, deleted: withoutOne(known.deleted, one.record) }
  const rows = withRow(known.rows, { ...row, asked: turn })
  return withReturn(
    { ...known, rows: inTables(rows, { row, over: before, turn, end }, state.views) },
    one,
    end,
  )
}

export function openingReverted(
  state: WriteState,
  one: Pending,
  press: Press,
  { operationId, skipped: all, record }: RevertedOperation,
  at: Answered,
): WriteState {
  const { now, turn, end } = at
  const isUndo = press.way === 'undo'
  const isOld = turn < state.forgottenAt
  const forget = (next: WriteState): WriteState =>
    isOld ? { ...next, notice: forgottenNotice(next.notice) } : next
  const own = state.steps.all.find(({ id }) => id === press.step)
  // One of another type is in no row of the table, and nothing was typed into it there.
  const isOther = own?.of !== undefined
  const row = record == null ? null : rowFrom(record, one.view)
  const skipped = all.filter(({ id }) => id === one.record)
  const whole = skipped.find((skip) => skip.whole)
  if (operationId === null || whole !== undefined) {
    const code = codeFrom(UNDO_SKIPS, (whole ?? skipped[0])?.code ?? 'changed')
    const seen = row === null || isOld || isOther ? state : read(state, row, turn, [])
    const next = heard(fallen(seen, press, { code, cells: [] }))
    const isGone = code === 'record_deleted' && isUndo && !isOther
    return forget(isGone ? withDeleted(next, one.record, end) : next)
  }
  // Somebody may have brought it back before the answer that was lost was asked for again.
  const isDeleted = isUndo && row === null
  const seen = isOther ? state : isDeleted ? deleted(state, one, end) : back(state, one, row, at)
  const saved = { operation: operationId, record: one.record, spots: [], at: now, turn: end }
  const done: WriteState = {
    ...{ ...heard(seen), savedAt: now, saved: [...state.saved, saved] },
    warnings: new Map([...state.warnings].filter(([id]) => id !== one.record)),
  }
  const flipped = ({ name: called, canDelete, ...step }: Step): Step => ({
    ...{ ...bare(step), operation: operationId, isUndone: isUndo, place: press.at },
    ...(called === undefined ? {} : { name: called }),
    ...(canDelete === undefined ? {} : { canDelete }),
  })
  const { name, of } = own ?? {}
  const notice: Notice = {
    ...{ ...noticeOf(press, []), opening: { isDone: true } },
    ...(name === undefined ? {} : { name }),
    ...(of === undefined ? {} : { of }),
  }
  if (skipped.length > 0) {
    const half = {
      ...done,
      steps: {
        ...done.steps,
        all: done.steps.all.map((step) => (step.id === press.step ? flipped(step) : step)),
      },
    }
    const code = codeFrom(UNDO_SKIPS, skipped[0]?.code ?? '')
    return forget(fallen(half, press, { code, cells: cellsOf(state, one, skipped), isDone: true }))
  }
  const next = { ...workedThrough(done, press, (step) => [flipped(step)]), notice }
  const step = next.steps.all.find(({ id }) => id === press.step)
  // Whoever may not delete it does not bring it back, nor what was done before it.
  const isFinal = isUndo && step?.canDelete === false
  return forget(
    isFinal ? { ...next, steps: { ...next.steps, all: withoutRedo(next.steps.all, step) } } : next,
  )
}

/** The cells that did not come back with it, as far as the table has them. */
function cellsOf(
  { views }: WriteState,
  { view }: Pending,
  skipped: RevertedOperation['skipped'],
): readonly NoticeCell[] {
  const spots: readonly CellSpot[] = views.get(view)?.spots ?? []
  return skipped
    .flatMap(({ fields }) => fields)
    .flatMap(({ path, item }) =>
      spots.filter((spot) => spot.field === path && (item === undefined || spot.item === item)),
    )
    .map((spot) => ({ spot }))
}
