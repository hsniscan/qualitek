import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { RevertedOperation } from '../api/records-client.ts'
import { comesAgain, repeated, type Wait } from '../import/repeat.ts'
import { SILENT } from '../texts/bind/bind-run.ts'

// Saying yes or no to values that wait, part by part (decision 0034 §7), and undoing a yes. It knows no React and no
// words. A part without an answer is sent again as it was: the server does nothing twice.

/** Why a value was left as it is, as far as it makes a difference to the person. */
export const LEFT_OUT = ['changed', 'decided', 'gone', 'closed', 'same', 'unfit'] as const
export type LeftOut = (typeof LEFT_OUT)[number]
const WHY: Readonly<Partial<Record<string, LeftOut>>> = {
  ...({ value_changed: 'changed', version_conflict: 'changed', decided: 'decided' } as const),
  ...({ not_found: 'gone', record_deleted: 'gone', same_place: 'same' } as const),
  ...({ forbidden: 'closed', field_read_only: 'closed' } as const),
}

/** What the server says of one part. */
export interface Decided {
  /** Values that were written, or to which a no was said. */
  readonly done: number
  /** There was nothing to write any more. */
  readonly already: number
  readonly skipped: readonly { readonly code: string }[]
  readonly operationId: string | null
}

export interface DecideState {
  readonly phase: 'deciding' | 'ended' | 'undoing' | 'undone'
  /** Values that were asked for and answered. */
  readonly answered: number
  readonly total: number
  readonly done: number
  readonly already: number
  readonly leftOut: Readonly<Record<LeftOut, number>>
  /** They have said so: nothing goes after the part that is on its way. */
  readonly isStopping: boolean
  /** Why it has ended before its end. Null: it has not, or they have stopped it. */
  readonly reason: ErrorCode | null
  readonly undoReason: ErrorCode | null
  /** A part went, and nobody knows what came of it. */
  readonly isUnsure: boolean
  /** It can go on where it has ended. */
  readonly canGoOn: boolean
  /** Null: there is nothing to undo. */
  readonly operationId: string | null
  /** Records; `kept`: what was changed since stays as it is. */
  readonly undone: { readonly reverted: number; readonly kept: number } | null
}

export interface DecideRunOptions {
  readonly parts: readonly (readonly string[])[]
  readonly send: (ids: readonly string[]) => Promise<ApiResult<Decided>>
  readonly undo: (operationId: string) => Promise<ApiResult<RevertedOperation>>
  readonly wait: Wait
}
export interface DecideRun {
  readonly state: () => DecideState
  readonly subscribe: (listener: () => void) => () => void
  /** Also once more, where `canGoOn` says so. */
  readonly start: () => Promise<void>
  readonly stop: () => void
  readonly undo: () => Promise<void>
  /** Nobody looks any more: nothing is sent after what is on its way. */
  readonly leave: () => void
}

export function createDecideRun({ parts, send, undo, wait }: DecideRunOptions): DecideRun {
  const left = new AbortController()
  const listeners = new Set<() => void>()
  let sent = 0
  let state: DecideState = {
    ...{ phase: 'ended', answered: 0, done: 0, already: 0 },
    total: parts.reduce((sum, { length }) => sum + length, 0),
    leftOut: { changed: 0, decided: 0, gone: 0, closed: 0, same: 0, unfit: 0 },
    ...{ isStopping: false, reason: null, undoReason: null, isUnsure: false },
    ...{ canGoOn: parts.length > 0, operationId: null, undone: null },
  }
  const change = (next: Partial<DecideState>): void => {
    state = { ...state, ...next }
    for (const listener of [...listeners]) listener()
  }
  const isLeft = (): boolean => left.signal.aborted

  /** False: it ends here. */
  async function sendPart(ids: readonly string[]): Promise<boolean> {
    const once = async (): Promise<ApiResult<Decided>> => {
      const answer = await send(ids)
      if (!answer.ok && SILENT.has(answer.error.code)) change({ isUnsure: true })
      return answer
    }
    const answer = await repeated(once, wait, left.signal)
    if (!answer.ok) {
      const { code } = answer.error
      const canGoOn = comesAgain(code) || SILENT.has(code)
      change({ phase: 'ended', reason: code, isStopping: false, canGoOn })
      return false
    }
    const { done, already, skipped, operationId } = answer.data
    const leftOut = { ...state.leftOut }
    for (const { code } of skipped) leftOut[WHY[code] ?? 'unfit'] += 1
    sent += 1
    change({
      ...{ answered: state.answered + ids.length, done: state.done + done, leftOut },
      ...{ already: state.already + already, isUnsure: false },
      operationId: operationId ?? state.operationId,
    })
    return true
  }

  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    start: async () => {
      if (state.phase !== 'ended' || !state.canGoOn) return
      change({ phase: 'deciding', reason: null, canGoOn: false })
      for (let part = parts[sent]; part !== undefined; part = parts[sent]) {
        if (state.isStopping || isLeft()) break
        if (!(await sendPart(part))) return
      }
      change({ phase: 'ended', isStopping: false })
    },
    stop: () => {
      if (state.phase === 'deciding') change({ isStopping: true })
    },
    undo: async () => {
      const { operationId } = state
      if (state.phase !== 'ended' || operationId === null) return
      change({ phase: 'undoing', undoReason: null, canGoOn: false })
      const answer = await repeated(() => undo(operationId), wait, left.signal)
      if (answer.ok) {
        const { reverted, skipped } = answer.data
        const kept = new Set(skipped.map(({ id }) => id)).size
        change({ phase: 'undone', undone: { reverted, kept } })
      } else if (answer.error.code === 'already_reverted')
        change({ phase: 'undone', undone: { reverted: 0, kept: 0 } })
      else change({ phase: 'ended', undoReason: answer.error.code })
    },
    leave: () => {
      left.abort()
    },
  }
}
