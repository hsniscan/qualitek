import type { ApiResult } from '../../api/contract.ts'
import type { RevertedOperation, Reversal } from '../../api/records-client.ts'
import { pathOf, textAt } from '../marks/marks.ts'
import { approvalReverted } from './approval.ts'
import { plainOf, spotKey, valueAt, type CellSpot } from './cell-spot.ts'
import { fateOf, type HaltCode } from './fate.ts'
import { inTables, knownIn, withOwn, withRow } from './known-rows.ts'
import { SHARED } from './lookup.ts'
import { withOwnChange } from './own-changes.ts'
import { dropped, isLookup, isWhole, listed } from './pending-fate.ts'
import {
  fresh,
  has,
  isAt,
  isOnItsWay,
  plainIn,
  type Brings,
  type Pending,
  type Queue,
  type ReadRow,
} from './pending.ts'
import { pressedOnRules, rulesWorkedOn } from './rules-step.ts'
import {
  bare,
  deletes,
  isOfRecord,
  nextStep,
  onItsWay,
  withoutStep,
  type Press,
  type Step,
  type Steps,
  type Way,
  type WholeKind,
  type WindowDid,
} from './steps.ts'
import { codeFrom, UNDER_WAY, UNDO_REFUSALS, UNDO_SKIPS, type UndoCode } from './undo-codes.ts'
import {
  forgottenNotice,
  movedNotice,
  type Notice,
  type NoticeCell,
  type Shown,
} from './undo-notice.ts'
import { renamedTo } from './renamed-places.ts'
import { settledBehind, versionBefore } from './undo-behind.ts'
import { openingReverted } from './undo-opening.ts'
import { failedNotice, fallen, lineOf, noticeOf, workedThrough, writeOf } from './undo-press.ts'
import { isOnPage } from './view-id.ts'
import {
  again,
  heard,
  MOST_FAULTS,
  read,
  rowFrom,
  type Answered,
  type WriteState,
} from './write-state.ts'

// What a press on "Undo" or "Redo" makes of the step it is for, and what the answer to an undoing changes (decision
// 0029, sections 1, 2 and 4). One press after the other. What has not been sent is only taken out of the queue; an
// undoing at the server stands in the line of its record like a write, with no cell of its own. To take the opening of a
// record back deletes it, and so does its deletion done again: the person is asked first, at once and never later.
// Plain data and functions; who sends it is in write-store.ts, and what the answer means for a whole record in
// undo-opening.ts.

/** Nobody knows whether the record is there, or it is not: nothing is undone in it. */
const isUnsaved = (queue: Queue, record: string): boolean =>
  queue.some((one) => one.kind === 'create' && one.record === record)

/** What the press leads to in each cell. */
const bringsOf = (way: Way, step: Step, one: Pending | undefined): readonly Brings[] => {
  if (one !== undefined)
    return one.cells.map(({ spot, value, bases }) => ({
      spot,
      plains: way === 'undo' ? bases : [plainOf(value)],
    }))
  return step.cells.map(({ spot, value, bases }) => ({
    spot,
    plains: way === 'undo' ? bases : [value],
  }))
}

/**
 * Its place in the line of the record is that of the press: what was typed before goes first, what is typed later
 * waits for it. Also of a write that is not sent yet: it may be by the time the press has its turn.
 */
function inLine(state: WriteState, press: Press, now: number, operation: string | null): Queue {
  const step = state.steps.all.find(({ id }) => id === press.step)
  if (step === undefined || lineOf(state.queue, press) !== undefined) return state.queue
  const { record, view } = press
  const isWhole = isOfRecord(step)
  const withdraws = press.way === 'undo' ? step.asked?.ids : undefined
  const entry: Pending = {
    ...{ ...fresh, id: press.id, kind: 'revert', record, view, cells: [], near: [], at: now },
    ...{ phase: 'waiting', version: null },
    request: step.request === undefined ? null : { id: step.request, version: 0 },
    revert: {
      ...{ press: press.id, operation, ...(isWhole ? { isWhole } : {}) },
      ...(withdraws === undefined ? {} : { withdraws }),
      // The record stays as it is when something is only taken back.
      brings:
        isWhole || withdraws !== undefined
          ? []
          : bringsOf(press.way, step, writeOf(state.queue, step.id) ?? step.left),
    },
  }
  // Asked before, and nobody knows what came of it: this one says it again.
  const rest = state.queue.filter(({ id, revert }) => revert === undefined || id !== step.request)
  // The press of a cell in a row that was not saved yet comes late. Behind one that was pressed after it, it would wait
  // for that one, and that one for it: the deletion of the row goes alone.
  const { presses } = state.steps
  const later = presses.slice(presses.findIndex(({ id }) => id === press.id) + 1)
  const at = rest.findIndex(({ revert }) => later.some(({ id }) => id === revert?.press))
  return at === -1 ? [...rest, entry] : [...rest.slice(0, at), entry, ...rest.slice(at)]
}

/** Somebody has pressed. It is bound to its step now, as if all that were pressed before had been done. */
export function pressed(
  state: WriteState,
  {
    view,
    way,
    id,
    now,
  }: { readonly view: string; readonly way: Way } & {
    readonly id: string
    readonly now: number
  },
): WriteState {
  const asked = questionIn(state.steps)
  // They have not answered yet; or they have gone to another table instead.
  if (asked !== undefined && isOnPage(asked.view, view)) return state
  const steps = withoutQuestion(state.steps)
  const coming = onItsWay(steps, view, way)
  if (coming !== undefined) {
    const { record, name, wanted, view: own } = coming
    const did = wanted ?? 'return'
    const named = name === undefined ? {} : { name }
    const notice = movedNotice({ id, view: own, record, ...named }, did, UNDER_WAY[did])
    return { ...state, steps, notice }
  }
  const step = nextStep(steps, view, way)
  if (step === undefined)
    return {
      ...{ ...state, steps },
      notice: failedNotice({ id, way, view }, { code: 'none', cells: [] }),
    }
  if (step.kind === 'bound' || step.kind === 'accepted')
    return {
      ...{ ...state, steps },
      notice: failedNotice({ id, way, view }, { code: step.kind, cells: [] }),
    }
  if (step.kind === 'withdrawal')
    return {
      ...{ ...state, steps: withoutStep(steps, step.id) },
      notice: failedNotice({ id, way, view }, { code: step.kind, cells: [] }),
    }
  if (step.kind === 'rules') {
    const told = pressedOnRules({ ...state, steps }, step, { id, way, view })
    if (told !== null) return told
  }
  const { record, place } = step
  const own = writeOf(state.queue, step.id)
  const cells = isOfRecord(step)
    ? []
    : (own?.cells ?? step.left?.cells ?? step.asked?.write.cells ?? step.cells)
  // Not of a row that is still being filled in: there is nothing to delete.
  const isAsked = deletes(step.kind, way) && own?.request !== null
  const press: Press = {
    // The view of the step: its row and its columns are there, wherever on the page somebody has pressed.
    ...{ id, way, view: step.view, record, step: step.id, place, at: steps.count + 1 },
    spots: cells.map(({ spot }) => spot),
    ...(cells.some(({ heading }) => heading !== undefined)
      ? { headings: cells.map(({ heading }) => heading) }
      : {}),
    ...(isAsked ? { question: 'open' } : {}),
  }
  const next: WriteState = {
    // Until they have said so nothing is changed, nor what is told of the press before.
    ...{ ...state, notice: isAsked ? state.notice : null },
    steps: { ...steps, count: steps.count + 1, presses: [...steps.presses, press] },
  }
  return isAsked ? next : takenOn(next, press, now)
}

/** As far as it goes now; and its place in the line of the record, when it has to wait. */
function takenOn(state: WriteState, press: Press, now: number): WriteState {
  const worked = workedOff(state, now)
  const isWaiting = worked.steps.presses.some(({ id }) => id === press.id)
  // The rules stand in the line of no record: the strip over the table undoes them.
  const isOfRules = state.steps.all.some(({ id, kind }) => id === press.step && kind === 'rules')
  const isInLine =
    isWaiting &&
    !isOfRules &&
    (isPressOfRecord(worked, press) || !isUnsaved(worked.queue, press.record))
  return isInLine ? { ...worked, queue: inLine(worked, press, now, null) } : worked
}

const questionIn = ({ presses }: Steps): Press | undefined =>
  presses.find(({ question }) => question === 'open')
const withoutQuestion = (steps: Steps): Steps =>
  questionIn(steps) === undefined
    ? steps
    : { ...steps, presses: steps.presses.filter(({ question }) => question !== 'open') }

/** Whether the record is to be deleted. No: it is as if nobody had pressed. */
export function questionAnswered(
  state: WriteState,
  { id, isYes, now }: { readonly id: string; readonly isYes: boolean; readonly now: number },
): WriteState {
  const asked = questionIn(state.steps)
  if (asked?.id !== id) return state
  if (!isYes) return { ...state, steps: withoutQuestion(state.steps) }
  const press: Press = { ...asked, question: 'yes' }
  const presses = state.steps.presses.map((one) => (one === asked ? press : one))
  return takenOn({ ...state, notice: null, steps: { ...state.steps, presses } }, press, now)
}

const inRow = (row: ReadRow | null | undefined, spot: CellSpot): Shown | undefined => {
  const value = row == null ? undefined : valueAt(row.values, spot)
  if (row == null || value === undefined) return undefined
  const misfit = textAt(row, pathOf(spot))
  return { value, ...(misfit === undefined ? {} : { misfit }) }
}
/** What the cell shows: of this person's own what was typed there last and is not saved yet, or what was read. */
const standing = (
  queue: Queue,
  record: string,
  row: ReadRow | undefined,
  spot: CellSpot,
): Shown | undefined => {
  const waiting = queue.findLast((one) => isOnItsWay(one) && has(one, record, spotKey(spot)))
  const typed = waiting?.cells.find((cell) => isAt(cell, spotKey(spot)))
  return typed === undefined ? inRow(row, spot) : { typed }
}
const cellFrom = (spot: CellSpot, from: Shown | undefined, to: Shown | undefined): NoticeCell => ({
  ...{ spot },
  ...(from === undefined || to === undefined ? {} : { from, to }),
})

/** Not written yet, or not to be: it goes out of the queue, and nobody is asked. */
function takenOut(state: WriteState, press: Press, one: Pending): WriteState {
  const row = knownIn(state.rows, one.record, press.view)
  // What was typed there or beside it since goes on from what stood there before this one.
  const queue =
    one.phase === 'listed' ? state.queue : listed(state.queue, one, { code: 'left_open' })
  const next = workedThrough({ ...state, queue: dropped(queue, one.id) }, press, (step) => [
    { ...step, isUndone: true, place: press.at, left: one },
  ])
  const now = (spot: CellSpot): Shown | undefined => standing(next.queue, one.record, row, spot)
  const done = one.cells.map((cell) => cellFrom(cell.spot, { typed: cell }, now(cell.spot)))
  return { ...next, notice: noticeOf(press, done, one.number) }
}

/** With it others see the record: that was agreed to of the first time only. */
const isShared = ({ cells, phase }: Pending): boolean =>
  phase !== 'lookup' &&
  cells.some(({ look }) => look?.parts.some(({ shares }) => shares === true) === true)

/** Typed there while it waited: that is newer, and stays. Not what was on its way before. */
const isTypedOver = (state: WriteState, press: Press, spot: CellSpot): boolean =>
  state.steps.all.some(({ id, record, isUndone, place, cells }) => {
    if (record !== press.record || isUndone || place <= press.at) return false
    const own = writeOf(state.queue, id)?.cells ?? cells
    return own.some((cell) => isAt(cell, spotKey(spot)))
  })

/**
 * Back into the queue as it was, with what it was compared with: when somebody else has changed the cell meanwhile the
 * person is asked. A question that had no answer is there again, and so is a text that could not be read.
 */
function putBack(state: WriteState, press: Press, left: Pending, now: number): WriteState {
  const cells = left.cells.filter(({ spot }) => !isTypedOver(state, press, spot))
  if (cells.length === 0) return workedThrough(state, press, () => [])
  const isAsked = left.trouble?.asks !== undefined || !isWhole(left)
  const one: Pending =
    isAsked && left.phase === 'listed'
      ? { ...left, cells, at: now }
      : isShared(left)
        ? { ...left, ...fresh, cells, at: now, phase: 'listed', trouble: SHARED }
        : { ...left, ...fresh, cells, at: now, phase: isLookup(left) ? 'lookup' : 'waiting' }
  // Where it was asked for: what was typed since goes after it, or a rule might write over that (decision 0030).
  const line = lineOf(state.queue, press)
  const queue =
    line === undefined
      ? [...state.queue, one]
      : state.queue.map((other) => (other === line ? one : other))
  const next = workedThrough({ ...state, queue }, press, (step) => {
    const name = left.number ?? step.name
    return [
      {
        ...{ ...bare(step), isUndone: false, place: press.at },
        ...(name === undefined ? {} : { name }),
      },
    ]
  })
  // The list says what is wrong with it.
  if (one.phase === 'listed') return next
  const row = knownIn(state.rows, one.record, press.view)
  const before = (spot: CellSpot): Shown | undefined => standing(state.queue, one.record, row, spot)
  const done = cells.map((cell) => cellFrom(cell.spot, before(cell.spot), { typed: cell }))
  return { ...next, notice: noticeOf(press, done, one.number) }
}

const isPressOfRecord = ({ steps }: WriteState, press: Press): boolean =>
  steps.all.some((step) => step.id === press.step && isOfRecord(step))

const UNSURE = {
  opening: 'opening_unsure',
  deletion: 'deletion_unsure',
  return: 'return_unsure',
  change: 'change_unsure',
  approval: 'approval_unsure',
} as const satisfies Readonly<Record<WholeKind | WindowDid, UndoCode>>

/** One press, as far as nobody has to be waited for; the same state when it waits. */
function workedOn(state: WriteState, press: Press, now: number): WriteState {
  const { queue, steps } = state
  if (press.question === 'open') return state
  const step = steps.all.find(({ id }) => id === press.step)
  const one = writeOf(queue, press.step)
  const fall = (code: UndoCode, isKept?: true): WriteState =>
    fallen(state, press, { code, ...(isKept === undefined ? {} : { isKept }) })
  if (step?.kind === 'rules') return rulesWorkedOn(state, press, step)
  const isSentOpening = step?.kind === 'opening' && one !== undefined && one.request !== null
  if (isUnsaved(queue, press.record) && !isSentOpening) return fall('row_unsaved', true)
  if (step === undefined) return fall('no_longer')
  // Typed over, or tried again: what stands there now nobody has asked to be undone.
  if (step.place !== press.place) return fall('no_longer', true)
  if (step.kind === 'unsure') {
    const isInBin = state.deleted.has(step.record)
    if (step.wanted === 'deletion' && isInBin) return fall('gone_before')
    if (step.isBack === true && !isInBin) return fall('back_unanswered')
    return fall(UNSURE[step.wanted ?? 'opening'])
  }
  // It was not saved when they pressed, so nobody was asked; now it is, and it would be deleted.
  if (deletes(step.kind, press.way) && press.question !== 'yes') return fall('opening', true)
  if (step.left !== undefined) return putBack(state, press, step.left, now)
  if (one !== undefined) {
    if (one.phase === 'sent') return state
    if (one.request === null) return takenOut(state, press, one)
    if (press.isAsked === true) return fall('write_unknown', true)
    // The same request once more, where it stands: before whatever waits for this press.
    const sent = { ...one, phase: 'sent', tries: 1, trouble: null } as const
    const asked: Press = { ...press, isAsked: true }
    return {
      ...state,
      queue: queue.map((other) =>
        other === one ? { ...sent, faults: 0, notBefore: 0, at: now } : other,
      ),
      steps: { ...steps, presses: steps.presses.map((other) => (other === press ? asked : other)) },
    }
  }
  const line = lineOf(queue, press)
  if (step.asked !== undefined && press.way === 'undo') {
    const withdraws = step.asked.ids
    if (line === undefined) return { ...state, queue: inLine(state, press, now, null) }
    // It stood in the line before its write had an answer.
    if (line.revert === undefined || line.revert.withdraws !== undefined) return state
    const revert = { ...line.revert, withdraws, brings: [] }
    return {
      ...state,
      queue: queue.map((other) => (other === line ? { ...line, revert } : other)),
    }
  }
  if (step.operation === null) return fall('no_longer')
  const { operation } = step
  // It would write there under a name nobody has typed it under. One that has gone already only its answer ends.
  const type = state.views.get(step.view)?.type
  const isRenamed = step.cells.some((cell) => renamedTo(state.names, type, cell) !== undefined)
  if (isRenamed && line?.phase !== 'sent') return fall('place_renamed')
  if (line === undefined) return { ...state, queue: inLine(state, press, now, operation) }
  if (line.revert === undefined || line.revert.operation !== null) return state
  // Written by now, it says itself what it has replaced.
  const revert = { ...line.revert, operation, brings: bringsOf(press.way, step, undefined) }
  return { ...state, queue: queue.map((other) => (other === line ? { ...line, revert } : other)) }
}

/** Every press whose turn it is and that nobody has to answer first. */
export function workedOff(state: WriteState, now: number): WriteState {
  const [press] = state.steps.presses
  if (press === undefined) return state
  const next = workedOn(state, press, now)
  return next === state ? state : workedOff(next, now)
}

const stepOf = ({ steps }: WriteState, press: string): Step | undefined => {
  const step = steps.presses.find(({ id }) => id === press)?.step
  return steps.all.find(({ id }) => id === step)
}

/** What is asked of the server; null: it is no undoing whose turn has come. */
export function reversalOf(
  state: WriteState,
  { record, view, request, revert }: Pending,
  person: string,
): { readonly operation: string; readonly asked: Reversal } | null {
  const table = state.views.get(view)
  if (table === undefined || request === null || revert?.operation == null) return null
  const { of } = stepOf(state, revert.press) ?? {}
  // Of a record of another type the table has no column.
  const { type, columns } = of === undefined ? table : { type: of.type, columns: [] }
  return {
    operation: revert.operation,
    asked: { requestId: request.id, person, record: { type, id: record, columns } },
  }
}

type UndoFate =
  | { readonly is: 'again'; readonly why: 'offline' | 'fault' }
  | { readonly is: 'busy'; readonly seconds: number | null }
  | { readonly is: 'halt'; readonly code: HaltCode }
  | { readonly is: 'refused'; readonly code: UndoCode }
/** Of an undoing: what `forbidden` and `not_found` say of a write is not said of the record here. */
function undoFate(result: Extract<ApiResult<never>, { readonly ok: false }>): UndoFate {
  const fate = fateOf(result)
  const { code } = result.error
  if (fate.is === 'again' || fate.is === 'busy') return fate
  if (fate.is === 'halt' && code !== 'type_not_ready') return fate
  return { is: 'refused', code: codeFrom(UNDO_REFUSALS, code) }
}

/** Of several links in one cell not all may be seen: what the server did with it says more than what is there. */
const isComparable = ({ many }: CellSpot): boolean => many !== true

type Skipped = RevertedOperation['skipped'][number]
const codeIn = (skipped: readonly Skipped[], { field, item }: CellSpot): UndoCode | undefined => {
  const found = skipped.find(
    ({ fields, whole }) =>
      whole ||
      fields.length === 0 ||
      fields.some((one) => one.path === field && (item === undefined || one.item === item)),
  )
  return found === undefined ? undefined : codeFrom(UNDO_SKIPS, found.code)
}

/** The rows as they are known now, with all that the answer says of the record. */
function rowsAfter(
  state: WriteState,
  one: Pending,
  row: ReadRow,
  {
    before,
    isExact,
    ours,
    turn,
    end,
  }: Pick<Answered, 'turn' | 'end'> & {
    readonly before: number
    readonly isExact: boolean
    readonly ours: readonly CellSpot[]
  },
): WriteState {
  const own =
    turn < state.forgottenAt
      ? { ...state, rows: withOwn(state.rows, { ...row, asked: turn }, ours) }
      : isExact
        ? { ...state, rows: withRow(state.rows, { ...row, asked: turn }) }
        : read(state, row, turn, [
            // Of these it is said what stands there now: it is no news beside that.
            ...(one.revert?.brings ?? []).map(({ spot }) => spot),
            ...state.queue
              .filter(({ record }) => record === one.record)
              .flatMap(({ cells }) => cells.map(({ spot }) => spot)),
          ])
  // Where nothing was undone the next version is somebody else's: another table has not seen what they wrote.
  const over = isExact ? before : row.version
  return { ...own, rows: inTables(own.rows, { row, over, turn, end }, state.views) }
}

function reverted(
  state: WriteState,
  one: Pending,
  press: Press,
  answer: RevertedOperation,
  { now, turn, end }: Answered,
): WriteState {
  const step = state.steps.all.find(({ id }) => id === press.step)
  if (step === undefined) return workedThrough(state, press, () => [])
  const { judged } = step
  if (judged !== undefined) {
    const at = { now, turn, end, over: one.request?.version ?? 0 }
    return approvalReverted(state, one, { press, step, judged }, answer, at)
  }
  const { operationId, skipped: all, replayed, record } = answer
  const row = record == null ? null : rowFrom(record, one.view)
  const skipped = all.filter(({ id }) => id === one.record)
  // After the rights have changed no row is known, until something is typed into it. When the answer was lost, what is
  // known by now may be younger than what was undone.
  const over = one.request?.version ?? 0
  const before = over > 0 || replayed === true ? over : versionBefore(state, one)
  const isExact = operationId !== null && row !== null && before > 0 && row.version <= before + 1
  const brings = bringsOf(press.way, step, undefined)
  const results = brings.map(({ spot, plains }) => {
    const stands = row === null ? undefined : valueAt(row.values, spot)
    const isThere =
      stands !== undefined && isComparable(spot) ? plains.includes(plainOf(stands)) : undefined
    const code = codeIn(skipped, spot)
    // What the server has just done it need not show; of a request it had before only what stands there tells.
    const isDone =
      operationId !== null && code === undefined && (replayed !== true || isThere !== false)
    return { spot, code: isDone ? null : (code ?? 'changed'), isThere }
  })
  const isOld = turn < state.forgottenAt
  const was = knownIn(state.rows, one.record, one.view)
  // Something was undone, and there is only this cell: what the person typed is gone, and what stood there before does
  // not stand there. That is what a rule says by now (decision 0030, section 6); or, when the answer was lost, what
  // anybody may have written since.
  const [only, ...more] = results
  const isInstead =
    press.way === 'undo' &&
    operationId !== null &&
    only?.code === 'changed' &&
    isComparable(only.spot) &&
    more.length === 0
  const isRuled = isInstead && replayed !== true
  const done = results.flatMap(({ spot, code }) => (code === null || isInstead ? [spot] : []))
  const stayed = isInstead ? [] : results.filter(({ code }) => code !== null)
  const ours = results.flatMap(({ spot, isThere }) => (isThere === true ? [spot] : []))
  const known = row === null ? state : settledBehind(state, one.record, row, { before, isExact })
  const seen =
    row === null ? known : rowsAfter(known, one, row, { before, isExact, ours, turn, end })
  const saved = {
    ...{ operation: operationId ?? '', record: one.record, view: one.view },
    ...{ spots: done, at: now, turn: end },
  }
  // The server reads the row while it still holds it: what it has then is of this undoing. When the answer comes only
  // the second time, somebody else may have been there since, unless it is the very next version.
  const isMade = operationId !== null && (replayed !== true || isExact) && done.length > 0
  const own =
    row !== null && isMade
      ? withOwnChange(state.own, {
          ...{ record: one.record, version: row.version },
          plains: new Map(ours.map((spot) => [spotKey(spot), plainIn(row, spot)])),
        })
      : state.own
  const next: WriteState = {
    ...{ ...heard(seen), own },
    ...(operationId === null
      ? {}
      : {
          savedAt: now,
          saved: [...state.saved, saved],
          // They were about what stood there before.
          warnings: new Map([...state.warnings].filter(([id]) => id !== one.record)),
        }),
    // Undone, this person does not see the record any more; whoever deleted it says so by the code.
    closed:
      row === null && operationId !== null
        ? new Map([...state.closed, [one.record, end]])
        : state.closed,
  }
  const cells = isOld ? [] : done.map((spot) => cellFrom(spot, inRow(was, spot), inRow(row, spot)))
  const told = (): Notice | null => {
    // Something newer was typed there while it was on its way: that is what the person looks at.
    const left = cells.filter(({ spot }) => !isTypedOver(state, press, spot))
    if (left.length === 0 && cells.length > 0) return null
    if (isInstead) {
      const to = inRow(row, only.spot)
      const instead = { wasEmptied: step.cells[0]?.value === '', isKnown: isRuled }
      const cell = { spot: only.spot, ...(to === undefined ? {} : { to }) }
      return { ...noticeOf(press, [cell], step.name), instead }
    }
    return noticeOf(press, left, step.name)
  }
  const flipped = (last: Step): Step => {
    return {
      ...{ ...bare(last), operation: operationId, isUndone: press.way === 'undo', place: press.at },
      ...(last.name === undefined || isOld ? {} : { name: last.name }),
      cells: last.cells
        .filter(({ spot }) => done.includes(spot))
        .map((cell) =>
          isRuled && row !== null
            ? { ...cell, bases: [...cell.bases, plainIn(row, cell.spot)] }
            : cell,
        ),
    }
  }
  const forget = (state_: WriteState): WriteState =>
    isOld ? { ...state_, notice: forgottenNotice(state_.notice) } : state_
  const [wrong] = stayed
  if (done.length === 0 || operationId === null) {
    const code = wrong?.code ?? 'changed'
    const now_ = stayed.map(({ spot }) => {
      const to = inRow(row, spot)
      return { spot, ...(to === undefined || isOld ? {} : { to }) }
    })
    return forget(fallen(next, press, { code, cells: now_ }))
  }
  if (wrong !== undefined) {
    const half = {
      ...next,
      steps: {
        ...next.steps,
        all: next.steps.all.map((other) => (other.id === step.id ? flipped(other) : other)),
      },
    }
    const now_ = stayed.map(({ spot }) => {
      const to = inRow(row, spot)
      return { spot, ...(to === undefined ? {} : { to }) }
    })
    return forget(fallen(half, press, { code: wrong.code ?? 'changed', cells: now_, done: cells }))
  }
  const undone = (last: Step): Step => {
    const { whole } = last
    const step_ = flipped(last)
    // A part of it waited for a yes: done again it is asked for with the rest (asked.ts).
    return whole === undefined || isOld || press.way !== 'undo'
      ? step_
      : { ...step_, operation: null, left: whole }
  }
  const worked = workedThrough(next, press, (last) => [undone(last)])
  return forget({ ...worked, notice: told() })
}

/** The server failed too often: nobody knows whether it was undone, until the row is read again. */
function givenUp(state: WriteState, one: Pending, press: Press, end: number): WriteState {
  const request = one.request?.id
  const { revert } = one
  const next = fallen(state, press, { code: 'undo_unknown', isKept: true })
  return {
    ...heard(next),
    // What is typed there now is compared with both. It holds up nothing.
    queue:
      revert === undefined || request === undefined
        ? next.queue
        : [
            ...next.queue,
            { ...one, ...fresh, id: request, phase: 'listed', revert: { ...revert, since: end } },
          ],
    steps: {
      ...next.steps,
      all: next.steps.all.map((step) =>
        step.id === press.step && request !== undefined ? { ...step, request } : step,
      ),
    },
  }
}

export function undoAnswered(
  state: WriteState,
  one: Pending,
  result: ApiResult<RevertedOperation>,
  at: Answered,
): WriteState {
  const press = state.steps.presses.find(({ id }) => id === one.revert?.press)
  if (press === undefined) return { ...state, queue: state.queue.filter(({ id }) => id !== one.id) }
  if (result.ok)
    return isPressOfRecord(state, press)
      ? openingReverted(state, one, press, result.data, at)
      : reverted(state, one, press, result.data, at)
  const fate = undoFate(result)
  switch (fate.is) {
    case 'again': {
      const isFault = fate.why === 'fault'
      if (isFault && one.faults + 1 >= MOST_FAULTS) return givenUp(state, one, press, at.end)
      return again(state, one, isFault, at.now)
    }
    case 'busy': {
      // The place of those that write many is taken: only this one waits for it.
      const notBefore = at.now + Math.max(1, fate.seconds ?? 1) * 1000
      const queue = state.queue.map((other) =>
        other.id === one.id ? { ...one, notBefore } : other,
      )
      return { ...heard(state), queue }
    }
    case 'halt':
      return { ...state, halted: fate.code }
    case 'refused': {
      const isOld = at.turn < state.forgottenAt
      const next = heard(fallen(state, press, { code: fate.code }))
      return isOld ? { ...next, notice: forgottenNotice(next.notice) } : next
    }
  }
}

/** The row was read again: what an undoing without an answer has made of it is known by now. */
export function reread(state: WriteState, row: ReadRow, asked: number): WriteState {
  const isKnown = ({ record, view, revert }: Pending): boolean =>
    record === row.id && view === row.view && revert?.since !== undefined && asked > revert.since
  if (!state.queue.some(isKnown)) return state
  const queue = state.queue.filter((one) => !isKnown(one))
  return settledBehind({ ...state, queue }, row.id, row, { before: 0, isExact: false })
}

export interface UndoSeen {
  readonly canUndo: boolean
  /** Not of the rules that were put to the records: the keys say where that is done again, a button would do nothing. */
  readonly canRedo: boolean
  /** The press that is being worked off in this table. */
  readonly now: Way | null
  readonly notice: Notice | null
  /** Whether this record is to be deleted: nothing is before the person has said so. */
  readonly question: Question | null
}
export interface Question extends Pick<Step, 'record' | 'name' | 'canDelete' | 'of'> {
  /** What was done with the record, and is undone by it; `deletion`: it is done again. Left out: it was opened. */
  readonly was?: 'deletion' | 'return'
  /** For the answer. */
  readonly id: string
}
export function undoSeen({ steps: all, notice }: WriteState, view: string): UndoSeen {
  const steps = withoutQuestion(all)
  const again = nextStep(steps, view, 'redo')
  return {
    canUndo: nextStep(steps, view, 'undo') !== undefined,
    canRedo: again !== undefined && again.kind !== 'rules',
    now: steps.presses.find((one) => isOnPage(one.view, view))?.way ?? null,
    notice: notice !== null && isOnPage(notice.view, view) ? notice : null,
    question: questionOf(all, view),
  }
}
function questionOf(steps: Steps, view: string): Question | null {
  const press = questionIn(steps)
  const step = steps.all.find(({ id }) => id === press?.step)
  if (press === undefined || step === undefined || !isOnPage(press.view, view)) return null
  const { record, name, canDelete, of, kind } = step
  return {
    ...{ id: press.id, record },
    ...(kind === 'deletion' || kind === 'return' ? { was: kind } : {}),
    ...(of === undefined ? {} : { of }),
    ...(name === undefined ? {} : { name }),
    ...(canDelete === undefined ? {} : { canDelete }),
  }
}
/** So many wait that the person has meant. */
export const pressesIn = (steps: Steps): number => withoutQuestion(steps).presses.length
