import type { ApiResult } from '../../api/contract.ts'
import type { RevertedOperation, WroteRecord } from '../../api/records-client.ts'
import { fateOf } from './fate.ts'
import { inTables, knownIn, withOwn, withRow } from './known-rows.ts'
import { withOwnChange } from './own-changes.ts'
import { gone } from './pending-fate.ts'
import type { Pending, ReadRow } from './pending.ts'
import {
  bare,
  changedStep,
  unnamed,
  withoutStep,
  type Judged,
  type Press,
  type Step,
  type Steps,
} from './steps.ts'
import { settledBehind } from './undo-behind.ts'
import { codeFrom, UNDO_SKIPS, type UndoCode } from './undo-codes.ts'
import { forgottenNotice, movedNotice, type Notice } from './undo-notice.ts'
import { fallen, noticeOf, workedThrough } from './undo-press.ts'
import {
  heard,
  read,
  rowFrom,
  type Answered,
  type SavedWrite,
  type WriteState,
} from './write-state.ts'

// Somebody says that a doubtful value is right, or takes that back (decision 0034 §4c). It is asked by itself and not in
// the line of the writes, which wait for it in that row; it is one step, to be undone. Plain data and functions.

export interface Asked {
  /** That of the request, and of the step. */
  readonly id: string
  readonly view: string
  readonly record: string
  readonly name?: string | undefined
  /** The version they have seen. */
  readonly version: number
  readonly judged: Judged
}

/** Rows in which one is on its way: nothing that was typed goes before its answer, which has the version for it. */
export const judgedNow = ({ all }: Steps): ReadonlySet<string> =>
  new Set(
    all
      .filter(({ isUnderWay, wanted }) => isUnderWay === true && wanted === 'approval')
      .map(({ record }) => record),
  )

const told = ({ id, view, record, name, judged }: Asked, code?: UndoCode): Notice => ({
  ...movedNotice({ id, view, record, ...(name === undefined ? {} : { name }) }, 'approval', code),
  judged,
})
const stepOf = ({ id, view, record, name, judged }: Asked): Parameters<typeof changedStep>[1] => ({
  ...{ id, view, record, name, judged, operation: null, cells: [] },
})

export const approvalAsked = (state: WriteState, asked: Asked): WriteState => ({
  ...{ ...state, notice: told(asked, 'approving') },
  // Said again it is the last thing they have done.
  steps: changedStep(withoutStep(state.steps, asked.id), { ...stepOf(asked), isUnderWay: true }),
})

/** The row as an answer has it, and what else was typed into it. `over`: the version it was made over. */
function rowsWith(
  state: WriteState,
  row: ReadRow,
  over: number,
  { turn, end }: Pick<Answered, 'turn' | 'end'>,
): WriteState {
  const isExact = row.version <= over + 1
  const known = settledBehind(state, row.id, row, { before: over, isExact })
  const now = { ...row, asked: turn }
  const waiting = state.queue
    .filter(({ record }) => record === row.id)
    .flatMap(({ cells }) => cells.map(({ spot }) => spot))
  const seen =
    turn < state.forgottenAt
      ? { ...known, rows: withOwn(known.rows, now, []) }
      : isExact
        ? { ...known, rows: withRow(known.rows, now) }
        : read(known, row, turn, waiting)
  const told = { row, over: isExact ? over : row.version, turn, end }
  return { ...seen, rows: inTables(seen.rows, told, state.views) }
}

/** Without its view: a write on a card has the list read again, and the row would go from a list of doubtful ones. */
const savedAs = (operation: string, record: string, { now, end }: Answered): SavedWrite => ({
  ...{ operation, record, spots: [], at: now, turn: end },
})

/** Nothing is doubtful there any more, though the record is as it was: a rule was changed, or a day has come. */
function withoutDoubt(state: WriteState, { record, view, judged }: Asked): WriteState {
  const row = knownIn(state.rows, record, view)
  if (row === undefined) return state
  const without = (all: ReadRow['doubts']): ReadRow['doubts'] => {
    const left = all?.filter(({ rule, path }) => rule !== judged.rule || path !== judged.path)
    return left === undefined || left.length === 0 ? undefined : left
  }
  const now = { ...row, doubts: without(row.doubts), approved: without(row.approved) }
  return { ...state, rows: withRow(state.rows, now) }
}

/** Not there for them any more. */
const closedTo = (state: WriteState, record: string, end: number): WriteState => ({
  ...{ ...state, queue: gone(state.queue, record, 'record_gone') },
  closed: new Map([...state.closed, [record, end]]),
})

export function approvalAnswered(
  before: WriteState,
  asked: Asked,
  result: ApiResult<WroteRecord>,
  at: Answered,
): WriteState {
  const { record, view, version, id } = asked
  const isOld = at.turn < before.forgottenAt
  const notice = (code?: UndoCode): Notice | null =>
    isOld ? forgottenNotice(told(asked, code)) : told(asked, code)
  /** It was not done. */
  const stays = (state: WriteState, code: UndoCode): WriteState => ({
    ...{ ...state, notice: notice(code) },
    steps: withoutStep(state.steps, id),
  })
  if (!result.ok && result.error.code === 'doubt_gone')
    return stays(heard(withoutDoubt(before, asked)), 'doubt_gone')
  const fate = fateOf(result)
  switch (fate.is) {
    case 'wrote': {
      const { operationId: operation, record: now } = fate.wrote
      const seen =
        now === null
          ? closedTo(before, record, at.end)
          : rowsWith(before, rowFrom(now, view), version, at)
      const state = heard(seen)
      // It was so already.
      if (operation === null) return { ...state, notice: null, steps: withoutStep(state.steps, id) }
      const step = {
        ...stepOf(asked),
        operation,
        ...(isOld ? { name: undefined, judged: unnamed(asked.judged) } : {}),
      }
      return {
        ...{ ...state, notice: notice(), savedAt: at.now },
        saved: [...state.saved, savedAs(operation, record, at)],
        own: withOwnChange(state.own, { record, version: version + 1, plains: new Map() }),
        steps: changedStep(state.steps, step),
      }
    }
    case 'again':
      return {
        ...{ ...before, notice: notice('approval_unsure') },
        steps: changedStep(before.steps, stepOf(asked)),
      }
    case 'busy':
      return stays(heard(before), 'approval_busy')
    case 'halt':
      return { ...stays(before, 'approval_failed'), halted: fate.code }
    case 'clash': {
      // Somebody else's: nothing in the row was this person's.
      const row = rowFrom(fate.now, view)
      return stays(heard(rowsWith(before, row, 0, at)), 'approval_changed')
    }
    case 'gone':
      return fate.code === 'forbidden'
        ? stays(heard(before), 'approval_forbidden')
        : stays(heard(closedTo(before, record, at.end)), 'approval_gone')
    case 'refused':
      return stays(heard(before), 'approval_failed')
  }
}

/** The answer to the undoing of one, or to its being done again. */
export function approvalReverted(
  before: WriteState,
  one: Pending,
  { press, step, judged }: { readonly press: Press; readonly step: Step; readonly judged: Judged },
  { operationId, skipped, record }: RevertedOperation,
  at: Answered & { readonly over: number },
): WriteState {
  const isOld = at.turn < before.forgottenAt
  const row = record == null ? null : rowFrom(record, one.view)
  const seen = heard(
    row !== null
      ? rowsWith(before, row, at.over, at)
      : operationId === null
        ? before
        : closedTo(before, one.record, at.end),
  )
  const forget = (state: WriteState): WriteState =>
    isOld ? { ...state, notice: forgottenNotice(state.notice) } : state
  const wrong = skipped.find(({ id }) => id === one.record)
  if (operationId === null || wrong !== undefined)
    return forget(
      fallen(seen, press, {
        code: wrong === undefined ? 'changed' : codeFrom(UNDO_SKIPS, wrong.code),
      }),
    )
  const isUndone = press.way === 'undo'
  const now: Judged = { ...judged, isApproved: judged.isApproved !== isUndone }
  const next: WriteState = {
    ...{ ...seen, savedAt: at.now },
    saved: [...seen.saved, savedAs(operationId, one.record, at)],
    own:
      row === null
        ? seen.own
        : withOwnChange(seen.own, {
            ...{ record: one.record, version: row.version },
            plains: new Map(),
          }),
  }
  const worked = workedThrough(next, press, (last) => [
    {
      ...{ ...bare(last), operation: operationId, isUndone, place: press.at },
      ...(isOld ? {} : { judged, ...(last.name === undefined ? {} : { name: last.name }) }),
    },
  ])
  return forget({ ...worked, notice: { ...noticeOf(press, [], step.name), judged: now } })
}
