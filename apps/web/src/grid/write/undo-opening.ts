import type { RevertedOperation } from '../../api/records-client.ts'
import type { CellSpot } from './cell-spot.ts'
import { intoBin, outOfBin, withDeleted } from './bin.ts'
import type { Pending } from './pending.ts'
import { bare, deletes, inTurn, withoutRedo, type Press, type Step } from './steps.ts'
import { codeFrom, UNDO_SKIPS } from './undo-codes.ts'
import { forgottenNotice, wholeOf, type Notice, type NoticeCell } from './undo-notice.ts'
import { fallen, noticeOf, workedThrough } from './undo-press.ts'
import { heard, read, rowFrom, type Answered, type WriteState } from './write-state.ts'

// What the answer means when something that was done with a whole record was undone, or done again (decision 0029,
// section 3; decision 0023, NK-3): the record is in the bin, or it is back. All of it or nothing; only a link to what
// was deleted meanwhile does not come back.

export function openingReverted(
  state: WriteState,
  one: Pending,
  press: Press,
  { operationId, skipped: all, record }: RevertedOperation,
  at: Answered,
): WriteState {
  const { now, turn, end } = at
  // As it was when that was sent first: a list that was read since may have had more.
  const back = { turn, end, over: one.request?.version ?? 0 }
  const isOld = turn < state.forgottenAt
  const forget = (next: WriteState): WriteState =>
    isOld ? { ...next, notice: forgottenNotice(next.notice) } : next
  const own = state.steps.all.find(({ id }) => id === press.step)
  const isDeleting = own !== undefined && deletes(own.kind, press.way)
  // One of another type is in no row of the table, and nothing was typed into it there.
  const isOther = own?.of !== undefined
  const row = record == null ? null : rowFrom(record, one.view)
  const skipped = all.filter(({ id }) => id === one.record)
  const whole = skipped.find((skip) => skip.whole)
  if (operationId === null || whole !== undefined) {
    const said = codeFrom(UNDO_SKIPS, (whole ?? skipped[0])?.code ?? 'changed')
    // Somebody else was there before: that it "was not deleted" is not to be said of one that is gone.
    const code = said === 'changed' && isDeleting && row === null ? 'record_deleted' : said
    const isBack = row !== null && !isOther && state.deleted.has(one.record)
    const seen = isBack
      ? // It is there all the same: somebody else has brought it back.
        outOfBin(state, one, row, back)
      : row === null || isOld || isOther
        ? state
        : read(state, row, turn, [])
    const next = heard(fallen(seen, press, { code, cells: [] }))
    const isGone = code === 'record_deleted' && isDeleting && !isOther
    return forget(isGone ? withDeleted(next, one.record, end) : next)
  }
  const isDeleted = isDeleting && row === null
  const seen = isOther
    ? state
    : isDeleted
      ? intoBin(state, one.record, end, one)
      : outOfBin(state, one, row, back)
  const saved = { operation: operationId, record: one.record, spots: [], at: now, turn: end }
  const done: WriteState = {
    ...{ ...heard(seen), savedAt: now, saved: [...state.saved, saved] },
    warnings: new Map([...state.warnings].filter(([id]) => id !== one.record)),
  }
  const flipped = ({ name: called, canDelete, ...step }: Step): Step => ({
    ...{ ...bare(step), operation: operationId, isUndone: press.way === 'undo', place: press.at },
    isAgain: true,
    ...(called === undefined ? {} : { name: called }),
    ...(canDelete === undefined ? {} : { canDelete }),
  })
  const { name, of } = own ?? {}
  const notice: Notice = {
    ...{ ...noticeOf(press, []), ...wholeOf(own?.kind, true) },
    ...(name === undefined ? {} : { name }),
    ...(of === undefined ? {} : { of }),
  }
  const moved = done.steps.all.map((step) => (step.id === press.step ? flipped(step) : step))
  const allNow = own === undefined ? moved : inTurn(moved, flipped(own), operationId)
  const half = { ...done, steps: { ...done.steps, all: allNow } }
  // It is not as the press would have it: when the answer was lost somebody may have come before it was asked for again,
  // or the record is not open to this person any more. The page does not say what it cannot show.
  if (isDeleting !== (row === null))
    return forget(fallen(half, press, { code: 'undo_unknown', isKept: true }))
  if (skipped.length > 0) {
    const code = codeFrom(UNDO_SKIPS, skipped[0]?.code ?? '')
    return forget(fallen(half, press, { code, cells: cellsOf(state, one, skipped), isDone: true }))
  }
  const worked = workedThrough(done, press, (step) => [step])
  const next = { ...worked, steps: { ...worked.steps, all: allNow }, notice }
  const step = next.steps.all.find(({ id }) => id === press.step)
  // Whoever may not delete it does not bring it back, nor what was done before it.
  const isFinal = isDeleting && press.way === 'undo' && step?.canDelete === false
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
