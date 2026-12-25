import type { ApiResult } from '../../api/contract.ts'
import type { RevertedOperation, Reversal } from '../../api/records-client.ts'
import { plainOf, spotKey, valueAt, type CellSpot } from './cell-spot.ts'
import { fateOf, type HaltCode } from './fate.ts'
import { inTables, knownIn, withOwn, withRow } from './known-rows.ts'
import { SHARED } from './lookup.ts'
import { dropped, isLookup, isWhole, listed } from './pending-fate.ts'
import {
  fresh,
  isAt,
  plainIn,
  type Brings,
  type Near,
  type Pending,
  type PendingCell,
  type Queue,
  type ReadRow,
} from './pending.ts'
import { bare, nextStep, type Press, type Step, type Steps, type Way } from './steps.ts'
import { forgottenNotice, type Notice, type NoticeCell, type Shown } from './undo-notice.ts'
import { UNDO_REFUSALS, UNDO_SKIPS, type UndoCode } from './undo-codes.ts'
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
// undoing at the server stands in the line of its record like a write, with no cell of its own. Plain data and
// functions; who sends it is in write-store.ts.

const writeOf = (queue: Queue, id: string): Pending | undefined =>
  queue.find((one) => one.id === id && one.kind !== 'revert')
const lineOf = (queue: Queue, press: Press): Pending | undefined =>
  queue.find(({ revert }) => revert?.press === press.id)
const withoutLine = (queue: Queue, press: Press): Queue =>
  queue.filter(({ revert }) => revert?.press !== press.id)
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
  const entry: Pending = {
    ...{ ...fresh, id: press.id, kind: 'revert', record, view, cells: [], near: [], at: now },
    ...{ phase: 'waiting', version: null },
    request: step.request === undefined ? null : { id: step.request, version: 0 },
    revert: {
      ...{ press: press.id, operation },
      brings: bringsOf(press.way, step, writeOf(state.queue, step.id) ?? step.left),
    },
  }
  // Asked before, and nobody knows what came of it: this one says it again.
  const rest = state.queue.filter(({ id, revert }) => revert === undefined || id !== step.request)
  return [...rest, entry]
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
  const { steps } = state
  const step = nextStep(steps, view, way)
  if (step === undefined)
    return { ...state, notice: failedNotice({ id, way, view }, { code: 'none', cells: [] }) }
  const { record, place } = step
  const cells = writeOf(state.queue, step.id)?.cells ?? step.left?.cells ?? step.cells
  const press: Press = {
    ...{ id, way, view, record, step: step.id, place, at: steps.count + 1 },
    spots: cells.map(({ spot }) => spot),
  }
  const next: WriteState = {
    ...{ ...state, notice: null },
    steps: { ...steps, count: steps.count + 1, presses: [...steps.presses, press] },
  }
  const worked = workedOff(next, now)
  const isWaiting = worked.steps.presses.some((one) => one.id === id)
  const isCell = step.kind === 'cell' && !isUnsaved(worked.queue, record)
  return isWaiting && isCell ? { ...worked, queue: inLine(worked, press, now, null) } : worked
}

type At = Pick<Notice, 'id' | 'way' | 'view'> & Partial<Pick<Notice, 'record' | 'name' | 'next'>>
const failedNotice = (at: At, stayed: Notice['stayed'], passedOver = 0): Notice => ({
  ...{ record: null, ...at, stayed, passedOver, done: [] },
})

const without = (steps: Steps, step: Pick<Step, 'id'>): Steps => ({
  ...steps,
  all: steps.all.filter(({ id }) => id !== step.id),
})

interface Failure {
  readonly code: UndoCode
  /** The step stays where it is: it is what the next press is for as well. */
  readonly isKept?: true
  readonly cells?: readonly NoticeCell[]
  /** What was undone all the same. */
  readonly done?: readonly NoticeCell[]
}

/** The rest of the presses falls: worked off, they would change older cells while the person looks at this one. */
function fallen(state: WriteState, press: Press, failure: Failure): WriteState {
  const { code, isKept = false, cells, done = [] } = failure
  const step = state.steps.all.find(({ id }) => id === press.step)
  const { presses } = state.steps
  const left =
    isKept || step === undefined || done.length > 0 ? state.steps : without(state.steps, step)
  // What lies under one that cannot be done again would come in the wrong order.
  const isCleared = press.way === 'redo' && !isKept && done.length === 0
  const steps: Steps = {
    ...left,
    presses: [],
    all: isCleared ? left.all.filter((one) => one.view !== press.view || !one.isUndone) : left.all,
  }
  const older = code === 'opening' ? nextStep(steps, press.view, 'undo') : undefined
  const { id, way, view, record } = press
  return {
    ...{ ...state, steps },
    queue: presses.reduce(withoutLine, state.queue),
    notice: {
      ...{ id, way, view, record, done, passedOver: presses.length - 1 },
      ...(step?.name === undefined ? {} : { name: step.name }),
      stayed: { code, cells: cells ?? press.spots.map((spot) => ({ spot })) },
      ...(older?.kind === 'cell'
        ? {
            next: {
              record: older.record,
              spots: (writeOf(state.queue, older.id)?.cells ?? older.cells).map(({ spot }) => spot),
            },
          }
        : {}),
    },
  }
}

/** The press is done with. `step`: what has become of its step. */
const workedThrough = (
  state: WriteState,
  press: Press,
  step: (one: Step) => readonly Step[],
): WriteState => ({
  ...state,
  queue: withoutLine(state.queue, press),
  steps: {
    ...state.steps,
    presses: state.steps.presses.filter((one) => one !== press),
    all: state.steps.all.flatMap((one) => (one.id === press.step ? step(one) : [one])),
  },
})

const noticeOf = (press: Press, done: readonly NoticeCell[]): Notice => {
  const { id, way, view, record } = press
  return { id, way, view, record, done, stayed: null, passedOver: 0 }
}
const inRow = (row: ReadRow | null | undefined, spot: CellSpot): Shown | undefined => {
  const value = row == null ? undefined : valueAt(row.values, spot)
  return value === undefined ? undefined : { value }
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
  const done = one.cells.map((cell) => cellFrom(cell.spot, { typed: cell }, inRow(row, cell.spot)))
  return { ...next, notice: noticeOf(press, done) }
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
    return [{ ...bare(step), isUndone: false, place: press.at }]
  })
  // The list says what is wrong with it.
  if (one.phase === 'listed') return next
  const row = knownIn(state.rows, one.record, press.view)
  const done = cells.map((cell) => cellFrom(cell.spot, inRow(row, cell.spot), { typed: cell }))
  return { ...next, notice: noticeOf(press, done) }
}

/** One press, as far as nobody has to be waited for; the same state when it waits. */
function workedOn(state: WriteState, press: Press, now: number): WriteState {
  const { queue, steps } = state
  const step = steps.all.find(({ id }) => id === press.step)
  const fall = (code: UndoCode, isKept?: true): WriteState =>
    fallen(state, press, { code, ...(isKept === undefined ? {} : { isKept }) })
  if (isUnsaved(queue, press.record)) return fall('row_unsaved', true)
  if (step === undefined) return fall('no_longer')
  // Typed over, or tried again: what stands there now nobody has asked to be undone.
  if (step.place !== press.place) return fall('no_longer', true)
  if (step.kind === 'unsure') return fall('opening_unsure')
  if (step.kind === 'opening') return fall('opening')
  if (step.left !== undefined) return putBack(state, press, step.left, now)
  const one = writeOf(queue, step.id)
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
  if (step.operation === null) return fall('no_longer')
  const { operation } = step
  const line = lineOf(queue, press)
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

/** The version that an undoing goes over, as far as it is known here. */
export const versionBefore = (state: WriteState, { record, view }: Pending): number =>
  Math.max(
    knownIn(state.rows, record, view)?.version ?? 0,
    ...state.queue.filter((one) => one.record === record).map(({ version }) => version ?? 0),
  )

/** What is asked of the server; null: it is no undoing whose turn has come. */
export function reversalOf(
  state: WriteState,
  { record, view, request, revert }: Pending,
  person: string,
): { readonly operation: string; readonly asked: Reversal } | null {
  const table = state.views.get(view)
  if (table === undefined || request === null || revert?.operation == null) return null
  const { type, columns } = table
  return {
    operation: revert.operation,
    asked: { requestId: request.id, person, record: { type, id: record, columns } },
  }
}

/** Whatever is not known here is a mistake of the program. */
const codeFrom = (codes: Readonly<Record<string, UndoCode>>, code: string): UndoCode =>
  Object.hasOwn(codes, code) ? (codes[code] ?? 'program_error') : 'program_error'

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

/** What was typed behind an undoing, once it has its answer. `isExact`: nobody else has written meanwhile. */
function behind(
  one: Pending,
  row: ReadRow,
  { before, isExact }: { readonly before: number; readonly isExact: boolean },
): Pending {
  // Typed over an older row, what somebody else had made of it by then is still theirs.
  const isFromThen = isExact && one.version !== null && one.version >= before
  const standing = (spot: CellSpot): string | undefined =>
    valueAt(row.values, spot) === undefined ? undefined : plainIn(row, spot)
  const nearNow = (near: Near): Near => {
    const now = standing(near.spot)
    if (now === undefined) return near
    const isOurs = isFromThen || now === near.plain || near.also?.includes(now) === true
    return isOurs ? { spot: near.spot, plain: now } : near
  }
  // The values stay as they were: what somebody else has written meanwhile is asked about.
  const cellNow = (cell: PendingCell): PendingCell => {
    const now = standing(cell.spot)
    return now === undefined || !isFromThen || cell.bases.includes(now)
      ? cell
      : { ...cell, bases: [...cell.bases, now] }
  }
  return {
    ...{ ...one, near: one.near.map(nearNow), cells: one.cells.map(cellNow) },
    version: isFromThen ? Math.max(one.version, row.version) : one.version,
  }
}
/** Also what was taken out of the queue and may come back. */
function settledBehind(
  state: WriteState,
  record: string,
  row: ReadRow,
  over: { readonly before: number; readonly isExact: boolean },
): WriteState {
  const now = (one: Pending): Pending =>
    one.record === record && one.kind !== 'revert' ? behind(one, row, over) : one
  return {
    ...state,
    queue: state.queue.map(now),
    steps: {
      ...state.steps,
      all: state.steps.all.map((step) =>
        step.left === undefined ? step : { ...step, left: now(step.left) },
      ),
    },
  }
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
  return { ...own, rows: inTables(own.rows, { row, over: before, turn, end }, state.views) }
}

function reverted(
  state: WriteState,
  one: Pending,
  press: Press,
  { operationId, skipped: all, replayed, record }: RevertedOperation,
  { now, turn, end }: Answered,
): WriteState {
  const step = state.steps.all.find(({ id }) => id === press.step)
  if (step === undefined) return workedThrough(state, press, () => [])
  const row = record == null ? null : rowFrom(record, one.view)
  const skipped = all.filter(({ id }) => id === one.record)
  // After the rights have changed no row is known, until something is typed into it.
  const over = one.request?.version ?? 0
  const before = over > 0 ? over : versionBefore(state, one)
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
    ...{ operation: operationId ?? '', record: one.record, spots: done, at: now, turn: end },
  }
  const next: WriteState = {
    ...heard(seen),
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
      row === null && operationId !== null ? new Set([...state.closed, one.record]) : state.closed,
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
      return { ...noticeOf(press, [cell]), instead }
    }
    return noticeOf(press, left)
  }
  const flipped = (last: Step): Step => {
    return {
      ...{ ...bare(last), operation: operationId, isUndone: press.way === 'undo', place: press.at },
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
  const worked = workedThrough(next, press, (last) => [flipped(last)])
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
  if (result.ok) return reverted(state, one, press, result.data, at)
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
  readonly canRedo: boolean
  /** The press that is being worked off in this table. */
  readonly now: Way | null
  readonly notice: Notice | null
}
export function undoSeen({ steps, notice }: WriteState, view: string): UndoSeen {
  return {
    canUndo: nextStep(steps, view, 'undo') !== undefined,
    canRedo: nextStep(steps, view, 'redo') !== undefined,
    now: steps.presses.find((one) => one.view === view)?.way ?? null,
    notice: notice?.view === view ? notice : null,
  }
}
