import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { ApiError, ApiResult } from '../api/contract.ts'
import { FORM_TIMING } from '../projects/form-support.ts'
import { isTyping } from './use-page-voice.ts'

/** What a people page does without a form of its own: the questions, a new link. One at a time. */
export interface PageAction {
  readonly pending: boolean
  readonly error: ApiError | null
  readonly alertRef: RefObject<HTMLDivElement | null>
  readonly run: (action: () => Promise<ApiResult<unknown>>) => Promise<void>
  /** An error whose form is gone from the page is shown here instead; null takes it away. */
  readonly show: (error: ApiError | null) => void
}

export function usePageAction(): PageAction {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const inFlight = useRef(false)

  // Every failure is an object of its own, so a second one like the first gets the focus too.
  useEffect(() => {
    if (error !== null && !isTyping()) alertRef.current?.focus()
  }, [error])

  const run = useCallback(async (action: () => Promise<ApiResult<unknown>>): Promise<void> => {
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    FORM_TIMING.submit()
    const result = await action()
    inFlight.current = false
    setPending(false)
    FORM_TIMING.done()
    setError(result.ok ? null : result.error)
  }, [])

  return useMemo(() => ({ pending, error, alertRef, run, show: setError }), [pending, error, run])
}
