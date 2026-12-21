import type { ReactElement, RefObject } from 'react'
import type { ApiError, ErrorCode } from '../api/contract.ts'
import { errorKey, type Translate } from '../messages.ts'

const SECONDS_PER_MINUTE = 60

export function errorText(
  t: Translate,
  error: Pick<ApiError, 'code' | 'retryAfterSeconds'>,
): string {
  if (error.code === 'too_many_attempts' && error.retryAfterSeconds !== null) {
    const minutes = Math.max(1, Math.ceil(error.retryAfterSeconds / SECONDS_PER_MINUTE))
    return t(minutes === 1 ? 'error_too_many_attempts_one' : 'error_too_many_attempts_other', {
      minutes,
    })
  }
  return t(errorKey(error.code))
}

export interface FormAlertProps {
  readonly t: Translate
  readonly error: Pick<ApiError, 'code' | 'retryAfterSeconds'> | null
  readonly alertRef?: RefObject<HTMLDivElement | null>
}

/** Always in the page so screen readers announce changes; empty means hidden. */
export function FormAlert({ t, error, alertRef }: FormAlertProps): ReactElement {
  return (
    <div ref={alertRef} role="alert" tabIndex={-1} className="alert">
      {error === null ? null : errorText(t, error)}
    </div>
  )
}

export const noticeError = (
  code: ErrorCode | null,
): Pick<ApiError, 'code' | 'retryAfterSeconds'> | null =>
  code === null ? null : { code, retryAfterSeconds: null }
