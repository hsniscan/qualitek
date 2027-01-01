import type { Label } from '../types.ts'
import { spotKey } from './cell-spot.ts'
import type { Pending, Queue } from './pending.ts'
import type { Press, Step, Steps } from './steps.ts'
import type { UndoCode } from './undo-codes.ts'
import { wholeOf, type Notice, type NoticeCell } from './undo-notice.ts'
import { isOnPage } from './view-id.ts'
import type { WriteState } from './write-state.ts'

// What every press comes to, whatever it is for (decision 0029, section 2): it is done with, or it falls and takes those
// behind it along.

export const writeOf = (queue: Queue, id: string): Pending | undefined =>
  queue.find((one) => one.id === id && one.kind !== 'revert')
export const lineOf = (queue: Queue, press: Press): Pending | undefined =>
  queue.find(({ revert }) => revert?.press === press.id)
export const withoutLine = (queue: Queue, press: Press): Queue =>
  queue.filter(({ revert }) => revert?.press !== press.id)

type At = Pick<Notice, 'id' | 'way' | 'view'>
export const failedNotice = (at: At, stayed: Notice['stayed']): Notice => ({
  ...{ ...at, record: null, stayed, passedOver: 0, done: [] },
})

const without = (steps: Steps, step: Pick<Step, 'id'>): Steps => ({
  ...steps,
  all: steps.all.filter(({ id }) => id !== step.id),
})

export interface Failure {
  readonly code: UndoCode
  /** The step stays where it is: it is what the next press is for as well. */
  readonly isKept?: true
  readonly cells?: readonly NoticeCell[]
  /** What was undone all the same; of a record that is back without all of it there may be no cell to name. */
  readonly done?: readonly NoticeCell[]
  readonly isDone?: boolean
}

/** The rest of the presses falls: worked off, they would change older cells while the person looks at this one. */
export function fallen(state: WriteState, press: Press, failure: Failure): WriteState {
  const { code, isKept = false, cells, done = [], isDone = done.length > 0 } = failure
  const step = state.steps.all.find(({ id }) => id === press.step)
  const { presses } = state.steps
  const left = isKept || step === undefined || isDone ? state.steps : without(state.steps, step)
  // What lies under one that cannot be done again would come in the wrong order.
  const isCleared = press.way === 'redo' && !isKept && !isDone
  const steps: Steps = {
    ...left,
    presses: [],
    all: isCleared
      ? left.all.filter((one) => !isOnPage(one.view, press.view) || !one.isUndone)
      : left.all,
  }
  const { id, way, view, record, headings } = press
  return {
    ...{ ...state, steps },
    queue: presses.reduce(withoutLine, state.queue),
    notice: {
      // The rules are of no single one.
      ...{ id, way, view, done, passedOver: presses.length - 1 },
      record: record === '' ? null : record,
      ...(step?.name === undefined ? {} : { name: step.name }),
      ...(headings === undefined ? {} : { headings: headingsBy(press) }),
      ...wholeOf(step?.kind, isDone),
      ...(step?.of === undefined ? {} : { of: step.of }),
      ...(step?.judged === undefined ? {} : { judged: step.judged }),
      stayed: { code, cells: cells ?? press.spots.map((spot) => ({ spot })) },
    },
  }
}

/** The press is done with. `step`: what has become of its step. */
export const workedThrough = (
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

/** What the columns are called by their spots: the notice may be read where there are none of them. */
const headingsBy = ({ spots, headings = [] }: Press): ReadonlyMap<string, Label> =>
  new Map(
    spots.flatMap((spot, at) => {
      const heading = headings[at]
      return heading === undefined ? [] : [[spotKey(spot), heading] as const]
    }),
  )

export const noticeOf = (press: Press, done: readonly NoticeCell[], name?: string): Notice => {
  const { id, way, view, record, headings } = press
  return {
    ...{ id, way, view, record, done, stayed: null, passedOver: 0 },
    ...(name === undefined ? {} : { name }),
    ...(headings === undefined ? {} : { headings: headingsBy(press) }),
  }
}
