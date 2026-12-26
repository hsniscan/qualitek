import { withoutStep, withTyping, type Press, type RulesAre, type Step } from './steps.ts'
import type { UndoCode } from './undo-codes.ts'
import type { Notice } from './undo-notice.ts'
import { fallen, workedThrough } from './undo-press.ts'
import type { WriteState } from './write-state.ts'

// The rules of a table were put to the records that stand, by the strip over it (decision 0030, section 5): that is a
// step like any other, and Ctrl+Z undoes it (decision 0029, "Uygula"dan sonra Ctrl+Z). Only the strip asks the server,
// whoever has pressed, so that it is undone once and both show the same; here it is said what the press leads to and
// what is told of it. Plain data and functions; who calls the strip is in write-store.ts.

/** What the strip says of it. `id`: that of the request it was put to the records with. */
export type RulesNews = { readonly id: string } & (
  | { readonly is: 'applying' }
  | { readonly is: 'applied'; readonly operation: string }
  /** Nothing was written. */
  | { readonly is: 'not_applied' }
  /** No answer came. `canRetry`: the strip still has a button that finds it out. */
  | { readonly is: 'unsure'; readonly canRetry: boolean }
  | { readonly is: 'undoing' }
  | { readonly is: 'undone'; readonly reverted: number; readonly skipped: number }
  | { readonly is: 'undone_before' }
  | { readonly is: 'undo_refused' }
  /** Nothing was undone, and it can be tried again. */
  | { readonly is: 'not_undone' }
  /** Without a button that finds it out it can be undone anew: the server says when it has been. */
  | { readonly is: 'undo_unsure'; readonly canRetry: boolean }
)

/** It is of many records, and in no line of any of them. */
export const NO_RECORD = ''

type At = Pick<Notice, 'id' | 'way' | 'view'>
const noticeWith = (
  { id, way, view }: At,
  step: string,
  code: UndoCode | null,
  skipped = 0,
): Notice => ({
  ...{ id, way, view, record: null, done: [], passedOver: 0, rules: { step, skipped } },
  stayed: code === null ? null : { code, cells: [] },
})

const codeIn = ({ stayed }: Notice): UndoCode | undefined => stayed?.code

const UNDOING: Readonly<Record<Exclude<RulesAre, 'applied'>, UndoCode>> = {
  applying: 'rules_applying',
  unsure: 'rules_unsure',
  lost: 'rules_lost',
  undoing: 'rules_undoing',
  undo_unsure: 'rules_undo_unsure',
}

/** What is told for as long as it is so. */
const UNTIL_NEWS: ReadonlySet<UndoCode> = new Set([
  'rules_applying',
  'rules_unsure',
  'rules_undo_unsure',
])

/** What a press on it is only told; null: it is undone. */
function toldOnly({ rules }: Step, way: Press['way']): UndoCode | null {
  const is = rules?.is ?? 'applied'
  if (is !== 'applied') return UNDOING[is]
  return way === 'redo' ? 'rules_again' : null
}

/**
 * Somebody has pressed, and this is the step it is for. Null: it is taken on like any other press; also of what is lost,
 * which goes with its press: said at once, the presses behind it would be for what is older before anybody has read it.
 */
export function pressedOnRules(state: WriteState, step: Step, at: At): WriteState | null {
  const code = toldOnly(step, at.way)
  if (code === null || code === 'rules_lost') return null
  return { ...state, notice: noticeWith(at, step.id, code) }
}

/** The turn of the press has come; the same state: the strip is to be asked (`rulesAsked`). */
export function rulesWorkedOn(state: WriteState, press: Press, step: Step): WriteState {
  if (step.place !== press.place) return fallen(state, press, { code: 'no_longer', isKept: true })
  const code = toldOnly(step, press.way)
  if (code === null) return state
  // Somebody has pressed in the strip meanwhile: it is what they wanted.
  if (code === 'rules_undoing')
    return {
      ...workedThrough(state, press, () => [step]),
      notice: noticeWith(press, step.id, code),
    }
  return fallen(state, press, { code, ...(code === 'rules_lost' ? {} : { isKept: true }) })
}

/** The press the strip is to be asked for now. */
export function rulesAsked({ steps }: WriteState): Press | null {
  const [press] = steps.presses
  const step = steps.all.find(({ id }) => id === press?.step)
  return press !== undefined && step?.kind === 'rules' && toldOnly(step, press.way) === null
    ? press
    : null
}

/** The press is done with, and what lies under the step waits for the end of it. */
export const rulesGoing = (state: WriteState, press: Press): WriteState => ({
  ...workedThrough(state, press, (step) => [
    { ...step, rules: { is: 'undoing', since: press.at } },
  ]),
  notice: noticeWith(press, press.step, 'rules_undoing'),
})
/** The strip is at something else: nothing was asked of the server. */
export const rulesNotGoing = (state: WriteState, press: Press): WriteState => ({
  ...withStep(state, press.step, (step) => ({ ...step, rules: { is: 'applied' } })),
  notice: noticeWith(press, press.step, 'rules_busy'),
})

const withStep = (state: WriteState, id: string, change: (step: Step) => Step): WriteState => ({
  ...state,
  steps: {
    ...state.steps,
    all: state.steps.all.map((one) => (one.id === id ? change(one) : one)),
  },
})

function begun(state: WriteState, id: string, view: string): WriteState {
  const steps = withTyping(withoutStep(state.steps, id), view)
  const step: Step = {
    ...{ id, view, kind: 'rules', record: NO_RECORD, place: steps.count, isUndone: false },
    ...{ operation: null, cells: [], rules: { is: 'applying' } },
  }
  return { ...state, steps: { ...steps, all: [...steps.all, step] }, notice: null }
}

/** `view`: of the table whose strip was pressed. A step that nobody knows any more is not made again by what is told late. */
export function ruled(before: WriteState, view: string, news: RulesNews): WriteState {
  const { id } = news
  if (news.is === 'applying') return begun(before, id, view)
  // Whatever has come of it: it is not being done any more, and the button they were sent to may have gone.
  const toldBefore = before.notice?.rules?.step === id ? codeIn(before.notice) : undefined
  const isOver = toldBefore !== undefined && UNTIL_NEWS.has(toldBefore)
  const state = isOver ? { ...before, notice: null } : before
  const step = state.steps.all.find((one) => one.id === id)
  if (step === undefined) return state
  const { notice, steps } = state
  const isWaitedFor = notice?.rules?.step === id && codeIn(notice) === 'rules_undoing'
  /** Only to whoever has pressed for it here and has done nothing since; the strip says it as well. */
  const told = (next: WriteState, code: UndoCode | null, skipped = 0): WriteState =>
    isWaitedFor ? { ...next, notice: noticeWith(notice, id, code, skipped) } : next
  const being = (is: RulesAre): WriteState =>
    withStep(state, id, (one) => ({ ...one, rules: { is } }))
  const gone = (): WriteState => ({ ...state, steps: withoutStep(steps, id) })
  switch (news.is) {
    case 'applied':
      return withStep(state, id, (one) => ({
        ...{ ...one, operation: news.operation, rules: { is: 'applied' } },
      }))
    case 'not_applied':
      return gone()
    case 'unsure':
      return being(news.canRetry ? 'unsure' : 'lost')
    case 'undoing': {
      if (step.rules?.is === 'undoing') return state
      const since = steps.count + 1
      const next = withStep(state, id, (one) => ({ ...one, rules: { is: 'undoing', since } }))
      return { ...next, steps: { ...next.steps, count: since }, notice: null }
    }
    case 'undone': {
      if (news.reverted === 0) return told(gone(), 'rules_none_left')
      const place = step.rules?.since ?? step.place
      const next = withStep(state, id, (one) => ({
        ...{ ...one, isUndone: true, place, rules: { is: 'applied' } },
      }))
      return told(next, null, news.skipped)
    }
    case 'undone_before':
      return told(gone(), 'rules_before')
    case 'undo_refused':
      return told(gone(), 'rules_refused')
    case 'not_undone':
      return told(being('applied'), 'rules_nothing_done')
    case 'undo_unsure': {
      if (!news.canRetry) return told(being('applied'), 'rules_undo_lost')
      const since = step.rules?.since
      const next = withStep(state, id, (one) => ({
        ...{ ...one, rules: { is: 'undo_unsure', ...(since === undefined ? {} : { since }) } },
      }))
      return told(next, 'rules_undo_unsure')
    }
  }
}
