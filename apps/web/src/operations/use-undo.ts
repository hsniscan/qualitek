import { useCallback, useMemo, useRef, useState } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { ApiError, ErrorCode } from '../api/contract.ts'
import type { RecentOperation, RecentPage } from '../api/operations-client.ts'
import type { RecordsClient } from '../api/records-client.ts'
import type { Translate } from '../messages.ts'
import type { LoadedStore } from '../people/use-loaded.ts'
import { usePageVoice, type PageVoice } from '../people/use-page-voice.ts'
import { undoneText } from './operation-text.ts'

/** Takes the focus once something was undone. */
export const LIST_HEADING = 'operations-list-heading'

/** Refusals that no second press changes: the question has nothing to confirm any more. */
const FINAL: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'already_reverted',
  'not_revertible',
  'forbidden',
  'not_found',
  'record_linked',
  'person_changed',
])

export interface AskedUndo {
  readonly operation: RecentOperation
  /** One for the question: a press after a lost answer asks for the same undoing and not for another. */
  readonly requestId: string
}

export interface Undo {
  readonly asked: AskedUndo | null
  readonly pending: boolean
  readonly error: ApiError | null
  readonly isFinal: boolean
  readonly voice: PageVoice
  readonly ask: (operation: RecentOperation) => void
  readonly confirm: () => void
  readonly close: () => void
}

export interface UndoWork {
  readonly t: Translate
  readonly user: AuthUser
  readonly projectId: string
  readonly records: Pick<RecordsClient, 'revertOperation'>
  readonly store: LoadedStore<RecentPage>
  readonly onOtherPerson: () => Promise<void>
}

export function useUndo(work: UndoWork): Undo {
  const { t, user, projectId, records, store, onOtherPerson } = work
  const { refresh } = store
  const voice = usePageVoice()
  const { say, focusOn } = voice
  const [asked, setAsked] = useState<AskedUndo | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const inFlight = useRef(false)

  const ask = useCallback(
    (operation: RecentOperation) => {
      say(null)
      setError(null)
      setAsked({ operation, requestId: crypto.randomUUID() })
    },
    [say],
  )
  const close = useCallback(() => {
    setAsked(null)
    setError(null)
  }, [])

  const confirm = useCallback(() => {
    if (asked === null || inFlight.current) return
    const run = async (): Promise<void> => {
      const { operation, requestId } = asked
      const body = { requestId, person: user.id }
      const result = await records.revertOperation(projectId, operation.id, body)
      if (!result.ok) {
        setError(result.error)
        if (result.error.code === 'person_changed') await onOtherPerson()
        else if (FINAL.has(result.error.code)) await refresh({ keep: true })
        return
      }
      await refresh({ keep: true })
      close()
      say({ text: undoneText(result.data, { t, locale: user.locale }), shown: true })
      // the button that was pressed has gone from its row
      focusOn(LIST_HEADING)
    }
    inFlight.current = true
    setPending(true)
    void run().finally(() => {
      inFlight.current = false
      setPending(false)
    })
  }, [asked, records, projectId, user, refresh, close, say, focusOn, onOtherPerson, t])

  const isFinal = error !== null && FINAL.has(error.code)
  return useMemo(
    () => ({ asked, pending, error, isFinal, voice, ask, confirm, close }),
    [asked, pending, error, isFinal, voice, ask, confirm, close],
  )
}
