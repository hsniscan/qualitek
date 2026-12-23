import { useCallback, useRef, useState } from 'react'
import type { ApiError, ApiResult, ErrorCode } from '../api/contract.ts'
import type { RoleAnswer, RoleChange, RolesClient } from '../api/roles-client.ts'
import { settle } from '../people/settle.ts'
import type { Refresh } from '../people/use-loaded.ts'
import { usePageAction, type PageAction } from '../people/use-page-action.ts'
import type { RolesData } from './use-roles.ts'

// A role change goes out twice (decision 0014, section 13): first to ask what it does, then, once the
// person has read that and agreed, with the word that says what they were shown. Whatever changed in
// between brings them back to the summary, never past it.

export type EffectAnswer = Extract<RoleAnswer, { readonly result: 'effect' }>

export type RoleRequest =
  | {
      readonly kind: 'change'
      readonly change: RoleChange
      /** A copy that goes out as a role of its own: what copying the role as it is would say. */
      readonly asCopy?: Extract<RoleChange, { readonly kind: 'copy' }>
    }
  | { readonly kind: 'revert'; readonly patchId: string }

/** A change somebody is asked about. */
export interface AskedChange {
  readonly request: RoleRequest
  readonly id: string
  readonly baseVersionId: string
  /** Null while the summary is read again. */
  readonly answer: EffectAnswer | null
  /** The same for the plain copy (`asCopy`). */
  readonly copy: EffectAnswer | null
  /** Who has the role changed after the summary was shown: it is shown again. */
  readonly again: boolean
  /** The agreement was sent and the server did not take it, or no answer came: sent again, it is still done only once. */
  readonly lost: ApiError | null
}

export interface RoleChanges {
  readonly action: PageAction
  readonly asked: AskedChange | null
  readonly ask: (request: RoleRequest) => void
  /** Removing: where the members of the role go. */
  readonly moveTo: (role: string) => void
  readonly confirm: () => void
  /** Also gives up a question that has no answer yet. */
  readonly cancel: () => void
  /** Asks again what got no answer because the server was busy or out of reach; null: nothing did. */
  readonly retry: (() => void) | null
}

/** `done`: what was changed, or null when it was so already. */
export type OnDone = (
  request: RoleRequest,
  done: Extract<RoleAnswer, { readonly result: 'applied' }>['change'] | null,
) => void

const NO_ANSWER: ReadonlySet<ErrorCode> = new Set([
  'network_error',
  'unknown_error',
  'service_busy',
])

type Ids = Pick<AskedChange, 'id' | 'baseVersionId'>

interface Shown {
  readonly answer: RoleAnswer
  readonly copy: EffectAnswer | null
}

/** The change as the page shows it once it has gone through; null while it is not there. */
const landedAs =
  (id: string) =>
  ({ roles }: RolesData): RoleAnswer | null => {
    const last = roles.lastChange
    if (last?.id !== id) return null
    const { action, role, at } = last
    const numbers = { moved: 0, cleared: 0, revoked: 0 }
    return {
      result: 'applied',
      change: { id, action, role, at, versionId: roles.versionId, ...numbers },
    }
  }

export function useRoleChange(
  client: RolesClient,
  projectId: string,
  store: { readonly refresh: Refresh<RolesData>; readonly newest: () => RolesData | null },
  onDone: OnDone,
): RoleChanges {
  const { refresh, newest } = store
  const action = usePageAction()
  const { run, show, forget } = action
  const [asked, setAsked] = useState<AskedChange | null>(null)
  const [unanswered, setUnanswered] = useState<RoleRequest | null>(null)
  const lastCopy = useRef<{
    readonly from: string
    readonly baseVersionId: string
    readonly answer: EffectAnswer
  } | null>(null)

  const send = useCallback(
    (
      request: RoleRequest,
      { id, baseVersionId }: Ids,
      confirmed: string | null,
    ): Promise<ApiResult<RoleAnswer>> =>
      request.kind === 'revert'
        ? client.revertRoleChange(projectId, { id, patchId: request.patchId, confirmed })
        : client.changeRole(projectId, { id, baseVersionId, change: request.change, confirmed }),
    [client, projectId],
  )

  /** The summary, with that of the plain copy beside it when there is one. */
  const look = useCallback(
    async (request: RoleRequest, ids: Ids): Promise<ApiResult<Shown>> => {
      const plain = request.kind === 'change' ? request.asCopy : undefined
      // Saving again after a second thought: what the plain copy would do has not changed. The server
      // counts every question.
      const known = lastCopy.current
      const kept =
        plain !== undefined &&
        known?.from === plain.from &&
        known.baseVersionId === ids.baseVersionId
          ? known.answer
          : null
      const [answer, copy] = await Promise.all([
        send(request, ids, null),
        plain === undefined || kept !== null
          ? null
          : send({ kind: 'change', change: plain }, { ...ids, id: crypto.randomUUID() }, null),
      ])
      if (!answer.ok) return answer
      if (copy !== null && !copy.ok) return copy
      const beside = copy?.data.result === 'effect' ? copy.data : kept
      if (plain !== undefined && beside !== null) {
        lastCopy.current = { from: plain.from, baseVersionId: ids.baseVersionId, answer: beside }
      }
      return { ok: true, data: { answer: answer.data, copy: beside } }
    },
    [send],
  )

  const ask = useCallback(
    (request: RoleRequest): void => {
      const versionId = newest()?.roles.versionId
      if (versionId === undefined) return
      const ids = { id: crypto.randomUUID(), baseVersionId: versionId }
      setUnanswered(null)
      void run(async (isCurrent) => {
        const result = await look(request, ids)
        if (!isCurrent()) return result
        if (!result.ok) {
          setAsked(null)
          if (NO_ANSWER.has(result.error.code)) setUnanswered(request)
          return settle(result, refresh, () => null)
        }
        const { answer, copy } = result.data
        if (answer.result === 'effect') {
          setAsked({ request, ...ids, answer, copy, again: false, lost: null })
        } else {
          setAsked(null)
          onDone(request, null)
        }
        return result
      })
    },
    [newest, run, look, refresh, onDone],
  )

  const moveTo = (role: string): void => {
    if (asked?.request.kind !== 'change' || asked.request.change.kind !== 'remove') return
    const { role: removed } = asked.request.change
    setAsked({ ...asked, answer: null })
    ask({
      kind: 'change',
      change: { kind: 'remove', role: removed, ...(role === '' ? {} : { move_to: role }) },
    })
  }

  const confirm = (): void => {
    const seen = asked?.answer?.seen
    if (asked === null || seen === undefined || asked.answer?.problem !== null) return
    const { request, id } = asked
    void run(async (): Promise<ApiResult<unknown>> => {
      const sent = await send(request, asked, seen)
      if (!sent.ok && sent.error.code === 'state_changed') {
        // Nobody agrees to what they were not shown: the summary is read again, and said to be new.
        const fresh = await look(request, asked)
        if (fresh.ok && fresh.data.answer.result === 'effect') {
          const { answer, copy } = fresh.data
          setAsked({ ...asked, answer, copy, again: true, lost: null })
          return fresh
        }
        setAsked(null)
        return settle(fresh.ok ? sent : fresh, refresh, () => null)
      }
      const result = await settle(sent, refresh, landedAs(id))
      if (!result.ok && NO_ANSWER.has(result.error.code)) {
        setAsked({ ...asked, lost: result.error })
        return { ok: true, data: null }
      }
      setAsked(null)
      if (result.ok) onDone(request, result.data.result === 'applied' ? result.data.change : null)
      return result
    })
  }

  const cancel = useCallback((): void => {
    forget()
    setAsked(null)
  }, [forget])

  const begin = useCallback(
    (request: RoleRequest): void => {
      show(null)
      ask(request)
    },
    [show, ask],
  )

  // Whatever else is done takes the error away, and with it what could be asked again.
  const retry =
    unanswered === null || action.error === null
      ? null
      : (): void => {
          begin(unanswered)
        }

  return { action, asked, ask: begin, moveTo, confirm, cancel, retry }
}
