import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { ErrorCode } from '../api/contract.ts'
import { FormAlert, noticeError } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { isSessionUnread } from '../session/use-auth-session.ts'

export interface SessionNoticeProps {
  readonly t: Translate
  readonly notice: ErrorCode | null
  /** The page says the same thing under this; it is not said twice. */
  readonly saidBelow: boolean
  /** The page has its own "try again", which asks for the session too. */
  readonly retryBelow: boolean
  readonly onRecheck: () => Promise<void>
  /** The notice is gone, and its button with it: focus has to go somewhere. */
  readonly onCleared: () => void
}

/**
 * Why there is no session. When it could not be read, the person may well be signed in: they can
 * ask again without reloading the page. Finding a session shows the page of the signed-in person.
 */
export function SessionNotice(props: SessionNoticeProps): ReactElement {
  const { t, notice, saidBelow, retryBelow, onRecheck, onCleared } = props
  const [checking, setChecking] = useState(false)
  const alertRef = useRef<HTMLDivElement>(null)
  const pressed = useRef(false)

  useEffect(() => {
    if (!pressed.current || checking) return
    pressed.current = false
    if (notice === null) onCleared()
    else alertRef.current?.focus()
  }, [checking, notice, onCleared])

  const recheck = async (): Promise<void> => {
    if (pressed.current) return
    pressed.current = true
    setChecking(true)
    await onRecheck()
    setChecking(false)
  }

  return (
    <>
      <FormAlert t={t} error={saidBelow ? null : noticeError(notice)} alertRef={alertRef} />
      {isSessionUnread(notice) && !retryBelow ? (
        <button
          type="button"
          className="button-secondary invite-recheck"
          aria-disabled={checking}
          onClick={() => {
            void recheck()
          }}
        >
          {t(checking ? 'loading' : 'retry')}
        </button>
      ) : null}
    </>
  )
}
