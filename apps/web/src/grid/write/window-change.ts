import { pathOf } from '../marks/marks.ts'
import { askedBy, askedStep, type Wrote } from './asked.ts'
import type { Moved, MovedAt } from './bin.ts'
import { plainOf, spotKey, valueAt, type CellSpot, type SpotValue } from './cell-spot.ts'
import { inTables, withOwn, withRow } from './known-rows.ts'
import { withOwnChange } from './own-changes.ts'
import { gone } from './pending-fate.ts'
import { fresh, type Pending, type ReadRow } from './pending.ts'
import { changedStep, withoutStep, type StepCell } from './steps.ts'
import { settledBehind } from './undo-behind.ts'
import type { UndoCode } from './undo-codes.ts'
import { forgottenNotice, movedNotice, type Notice } from './undo-notice.ts'
import {
  read,
  rowFrom,
  type SavedWrite,
  type WriteState,
  type WriteWarning,
} from './write-state.ts'

// Several cells of a record were changed in a window, which asks the server itself and then says here what came of it
// (decision 0023, NK-3 §4). It is one step: one "Undo" brings all of them back. Plain data and functions.

export type Became =
  /**
   * `under_way`: the page was left before the answer, and it is still told. `unsure`: they have closed the window, and
   * nobody knows whether it was done. `not_changed`: it was not, and nobody was there any more to read why.
   */
  | { readonly is: 'under_way' | 'not_changed' }
  /** `hasMore`: they typed on after it, and that was not sent. */
  | { readonly is: 'unsure'; readonly hasMore?: boolean }
  | {
      readonly is: 'written'
      /** Null: all of it stood there already. */
      readonly operation: string | null
      /** As the answer has it; null: this person does not see it any more. */
      readonly row: Omit<ReadRow, 'view'> | null
      /** The version it was written over. */
      readonly over: number
      readonly cells: readonly StepCell[]
      readonly warnings: readonly WriteWarning[]
      /** Only when some of it waits for a yes, or what waited was taken back: what the answer says, and what was sent. */
      readonly asked?: Pick<Wrote, 'proposed' | 'withdrawn'> & {
        readonly changes: readonly WindowChange[]
      }
    }

/** `text`: as the window writes it. */
export type WindowChange = SpotValue & { readonly text?: string }

/** With the same `request` it is said again, once more is known of it. */
export interface ChangedInWindow extends Omit<Moved, 'operation'> {
  readonly became: Became
}

type Written = Extract<Became, { readonly is: 'written' }>
const spotsOf = ({ cells }: Written): readonly CellSpot[] => cells.map(({ spot }) => spot)

/** The rows, and what was typed into the record since: what this person has done themselves is nobody's news. */
function rowsAfter(
  state: WriteState,
  became: Written & { readonly row: Omit<ReadRow, 'view'> },
  { view, turn, end }: Pick<MovedAt, 'turn' | 'end'> & { readonly view: string },
): WriteState {
  const row = rowFrom(became.row, view)
  const { over, cells, operation, asked } = became
  // Where all of it only waits the record is as it was: the next version is somebody else's.
  const isOnlyAsked = operation === null && asked !== undefined
  const isExact = row.version <= over + (isOnlyAsked ? 0 : 1)
  const known = settledBehind(state, row.id, row, { before: over, isExact })
  const mine = cells.flatMap(({ spot, value }) =>
    plainOf(valueAt(row.values, spot)) === value ? [spot] : [],
  )
  const waiting = state.queue
    .filter(({ record }) => record === row.id)
    .flatMap((one) => one.cells.map(({ spot }) => spot))
  const seen =
    turn < state.forgottenAt
      ? { ...known, rows: withOwn(known.rows, { ...row, asked: turn }, spotsOf(became)) }
      : isExact
        ? { ...known, rows: withRow(known.rows, { ...row, asked: turn }) }
        : read(known, row, turn, [...mine, ...waiting])
  return { ...seen, rows: inTables(seen.rows, { row, over, turn, end }, state.views) }
}

/** All that was sent, as if it had been typed into the cells: so it is asked for again. */
const asPending = (
  { record, view, name }: Pick<ChangedInWindow, 'record' | 'view' | 'name'>,
  { over, cells }: Written,
  changes: readonly WindowChange[],
  { id, now }: Pick<MovedAt, 'id' | 'now'>,
): Pending => {
  const bases = new Map(cells.map((cell) => [spotKey(cell.spot), cell.bases]))
  return {
    ...{ ...fresh, id, kind: 'update', record, view, near: [], version: over, at: now },
    ...(name === undefined ? {} : { number: name }),
    ...{ phase: 'waiting', request: { id, version: over } },
    cells: changes.map(({ spot, value, text = '' }) => ({
      ...{ spot, value, text, bases: bases.get(spotKey(spot)) ?? [''] },
    })),
  }
}

export function changedInWindow(
  state: WriteState,
  { record, view, name, request, became }: ChangedInWindow,
  { id, now, turn, end }: MovedAt,
): WriteState {
  const isOld = turn < state.forgottenAt
  const step = { id: request ?? id, view, record, name: isOld ? undefined : name }
  const told = (code?: UndoCode): Notice | null => {
    const asked = { id, view, record, ...(name === undefined ? {} : { name }) }
    const notice = movedNotice(asked, 'change', code)
    return isOld ? forgottenNotice(notice) : notice
  }
  const heard = (operation: string, spots: readonly CellSpot[]): readonly SavedWrite[] => [
    ...state.saved,
    { operation, record, spots, at: now, turn: end },
  ]
  const unknown = { ...step, operation: null, cells: [] }
  switch (became.is) {
    case 'under_way':
      return {
        ...{ ...state, notice: told('changing') },
        steps: changedStep(state.steps, { ...unknown, isUnderWay: true }),
      }
    case 'unsure': {
      const code = became.hasMore === true ? 'change_unsure_more' : 'change_unsure'
      return {
        // The lists and the rules of the table have to hear of what is only possible as well.
        ...{ ...state, notice: told(code), saved: heard('', []) },
        steps: changedStep(state.steps, unknown),
      }
    }
    case 'not_changed':
      return {
        ...{ ...state, notice: told('not_changed') },
        steps: withoutStep(state.steps, step.id),
      }
    case 'written': {
      const { operation, row, over, warnings, asked } = became
      // What waits is not written: nothing that is said of the cells of a write is said of those.
      const waiting = new Set((asked?.proposed ?? []).map(({ path }) => path))
      const cells = became.cells.filter(({ spot }) => !waiting.has(pathOf(spot)))
      const isOnlyAsked = operation === null && waiting.size > 0
      const plains = new Map(cells.map(({ spot, value }) => [spotKey(spot), value]))
      // Whoever stood in the window has seen it go; after that it is said.
      const isLate = state.steps.all.some((one) => one.id === step.id)
      const seen =
        row === null ? state : rowsAfter(state, { ...became, cells, row }, { view, turn, end })
      const next: WriteState = {
        ...{ ...seen, notice: isLate && !isOnlyAsked ? told() : null },
        savedAt: isOnlyAsked ? state.savedAt : now,
        ...(row === null
          ? {
              queue: gone(seen.queue, record, 'record_gone'),
              closed: new Map([...seen.closed, [record, end]]),
            }
          : {}),
        ...(isOld ? {} : { warnings: new Map([...seen.warnings, [record, warnings]]) }),
        ...(operation === null
          ? {}
          : {
              saved: heard(operation, spotsOf({ ...became, cells })),
              own: withOwnChange(state.own, { record, version: over + 1, plains }),
            }),
        steps:
          operation === null && !isOnlyAsked
            ? withoutStep(seen.steps, step.id)
            : changedStep(seen.steps, { ...step, operation, cells, isAsked: isOnlyAsked }),
      }
      // What was said of an earlier request is not so of this one.
      if (asked === undefined) return { ...next, told: null }
      const wrote = { ...asked, operationId: operation, record: row }
      const one = asPending(step, became, asked.changes, { id: step.id, now })
      const stepped =
        waiting.size === 0 ? next : { ...next, steps: askedStep(next.steps, one, wrote) }
      if (isOld) return stepped
      const said = askedBy(stepped, one, wrote, end)
      // Nobody has read in the window that the rest was saved: both are said.
      return operation !== null && isLate ? { ...said, notice: next.notice } : said
    }
  }
}
