import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { ApiError, ApiResult } from '../api/contract.ts'
import { FORM_TIMING } from '../projects/form-support.ts'
import { isTyping } from './use-page-voice.ts'

/** What a people page does without a form of its own: the questions, a new link. One at a time. */
export interface PageAction {
  readonly pending: boolean
  readonly error: ApiError | null
  readonly alertRef: RefObject<HTMLDivElement | null>
  /** `isCurrent`: false once the action was given up; its answer must not change the page then. */
  readonly run: (action: (isCurrent: () => boolean) => Promise<ApiResult<unknown>>) => Promise<void>
  /** Gives up what is running: the next one can start, and the late answer is thrown away. */
  readonly forget: () => void
  /** An error whose form is gone from the page is shown here instead; null takes it away. */
  readonly show: (error: ApiError | null) => void
}

export function usePageAction(): PageAction {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const inFlight = useRef(false)
  const turn = useRef(0)

  // Every failure is an object of its own, so a second one like the first gets the focus too.
  useEffect(() => {
    if (error !== null && !isTyping()) alertRef.current?.focus()
  }, [error])

  const run = useCallback<PageAction['run']>(async (action) => {
    if (inFlight.current) return
    inFlight.current = true
    turn.current += 1
    const mine = turn.current
    const isCurrent = (): boolean => turn.current === mine
    setPending(true)
    FORM_TIMING.submit()
    const result = await action(isCurrent)
    if (!isCurrent()) return
    inFlight.current = false
    setPending(false)
    FORM_TIMING.done()
    setError(result.ok ? null : result.error)
  }, [])

  const forget = useCallback((): void => {
    turn.current += 1
    inFlight.current = false
    setPending(false)
  }, [])

  return useMemo(
    () => ({ pending, error, alertRef, run, forget, show: setError }),
    [pending, error, run, forget],
  )
}
