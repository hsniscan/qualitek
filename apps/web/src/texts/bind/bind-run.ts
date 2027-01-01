import type { ApiResult, ErrorCode } from '../../api/contract.ts'
import type { BindCheck, BindSent } from '../../api/bind-schema.ts'
import type { RecordsClient } from '../../api/records-client.ts'
import { comesAgain, repeated, type Wait } from '../../import/repeat.ts'

// Linking a text on many records, part by part and as one operation, and undoing that (decision 0034 §4a). It knows no
// React and no words. A part without an answer is sent again as it was: the server does nothing twice.

/** As many as the server takes at once. */
export const PART = 1000

/** Why a record was left as it is, as far as it makes a difference to the person. */
export type LeftOut = 'changed' | 'closed' | 'unfit'
const LEFT_OUT: Readonly<Partial<Record<string, LeftOut>>> = {
  ...({ text_changed: 'changed', version_conflict: 'changed' } as const),
  ...({ record_deleted: 'changed', not_found: 'changed' } as const),
  ...({ forbidden: 'closed', field_read_only: 'closed' } as const),
}

export interface BindState {
  readonly phase: 'binding' | 'ended' | 'undoing' | 'undone'
  /** Records that were asked for and answered. */
  readonly done: number
  readonly total: number
  readonly written: number
  readonly leftOut: Readonly<Record<LeftOut, number>>
  /** They have said so: nothing goes after the part that is on its way. */
  readonly isStopping: boolean
  /** Why it has ended before its end. Null: it has not, or they have stopped it. */
  readonly reason: ErrorCode | null
  /** Why it was not undone. */
  readonly undoReason: ErrorCode | null
  /** A part went, and nobody knows what came of it: more may be linked than `written` says. */
  readonly isUnsure: boolean
  /** It can go on where it has ended. */
  readonly canGoOn: boolean
  /** Null: there is nothing to undo, or nobody knows by what name. */
  readonly operationId: string | null
  /** `kept`: what was changed since stays as it is. */
  readonly undone: { readonly reverted: number; readonly kept: number } | null
}

export interface BindRunOptions {
  readonly client: Pick<RecordsClient, 'bindTexts' | 'revertOperation'>
  readonly projectId: string
  readonly type: string
  readonly asked: Omit<BindSent, 'items' | 'requestId'>
  readonly items: BindCheck['items']
  readonly newId: () => string
  readonly wait: Wait
}
export interface BindRun {
  readonly state: () => BindState
  readonly subscribe: (listener: () => void) => () => void
  /** Also once more, where `canGoOn` says so. */
  readonly start: () => Promise<void>
  readonly stop: () => void
  readonly undo: () => Promise<void>
  /** Nobody looks any more: nothing is sent after what is on its way. */
  readonly leave: () => void
}

/** After these nobody knows whether the server has done it. */
export const SILENT: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'network_error',
  'unknown_error',
  'internal_error',
])

export function createBindRun(options: BindRunOptions): BindRun {
  const { client, projectId, type, asked, items, newId, wait } = options
  const [requestId, undoId] = [newId(), newId()]
  const left = new AbortController()
  const listeners = new Set<() => void>()
  let state: BindState = {
    ...{ phase: 'ended', done: 0, total: items.length, written: 0 },
    leftOut: { changed: 0, closed: 0, unfit: 0 },
    ...{ isStopping: false, reason: null, isUnsure: false, canGoOn: items.length > 0 },
    ...{ operationId: null, undone: null, undoReason: null },
  }
  const change = (next: Partial<BindState>): void => {
    state = { ...state, ...next }
    for (const listener of [...listeners]) listener()
  }
  const isLeft = (): boolean => left.signal.aborted

  /** False: it ends here. */
  async function sendPart(): Promise<boolean> {
    const part = items.slice(state.done, state.done + PART)
    const send = async (): ReturnType<typeof client.bindTexts> => {
      const answer = await client.bindTexts(projectId, type, { ...asked, requestId, items: part })
      if (!answer.ok && SILENT.has(answer.error.code)) change({ isUnsure: true })
      return answer
    }
    const answer = await repeated(send, wait, left.signal)
    if (!answer.ok) {
      const { code } = answer.error
      change({
        ...{ phase: 'ended', reason: code, isStopping: false },
        canGoOn: comesAgain(code) || SILENT.has(code),
      })
      return false
    }
    const { operationId, written, skipped } = answer.data
    const leftOut = { ...state.leftOut }
    for (const { code } of skipped) leftOut[LEFT_OUT[code] ?? 'unfit'] += 1
    change({
      ...{ done: state.done + part.length, written: state.written + written, leftOut },
      ...{ isUnsure: false, operationId: operationId ?? state.operationId },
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
      change({ phase: 'binding', reason: null, canGoOn: false })
      while (state.done < items.length && !state.isStopping && !isLeft())
        if (!(await sendPart())) return
      change({ phase: 'ended', isStopping: false })
    },
    stop: () => {
      if (state.phase === 'binding') change({ isStopping: true })
    },
    undo: async () => {
      const { operationId } = state
      if (state.phase !== 'ended' || operationId === null) return
      change({ phase: 'undoing', undoReason: null, canGoOn: false })
      const answer: ApiResult<{ readonly reverted: number; readonly skipped: readonly unknown[] }> =
        await repeated(
          () =>
            client.revertOperation(projectId, operationId, {
              ...{ requestId: undoId, person: asked.person },
            }),
          wait,
          left.signal,
        )
      if (answer.ok) {
        const { reverted, skipped } = answer.data
        change({ phase: 'undone', undone: { reverted, kept: skipped.length } })
      } else if (answer.error.code === 'already_reverted')
        change({ phase: 'undone', undone: { reverted: state.written, kept: 0 } })
      else change({ phase: 'ended', undoReason: answer.error.code })
    },
    leave: () => {
      left.abort()
    },
  }
}
