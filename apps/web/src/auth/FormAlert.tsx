import type { ReactElement, RefObject } from 'react'
import type { ApiError, ErrorCode, FieldError } from '../api/contract.ts'
import { errorKey, fieldErrorKey, type MessageKey, type Translate } from '../messages.ts'

const SECONDS_PER_MINUTE = 60

/** A form's own wording for a code whose general message would be vague there (limit_reached). */
export type ErrorWording = Readonly<Partial<Record<ErrorCode, MessageKey>>>

export function errorText(
  t: Translate,
  error: Pick<ApiError, 'code' | 'retryAfterSeconds'>,
  wording: ErrorWording = {},
): string {
  if (error.code === 'too_many_attempts' && error.retryAfterSeconds !== null) {
    const minutes = Math.max(1, Math.ceil(error.retryAfterSeconds / SECONDS_PER_MINUTE))
    return t(minutes === 1 ? 'error_too_many_attempts_one' : 'error_too_many_attempts_other', {
      minutes,
    })
  }
  return t(wording[error.code] ?? errorKey(error.code))
}

export interface FormAlertProps {
  readonly t: Translate
  readonly error: Pick<ApiError, 'code' | 'retryAfterSeconds'> | null
  readonly alertRef?: RefObject<HTMLDivElement | null>
  /** A field error with no field on screen: its own text replaces the generic one. */
  readonly field?: FieldError | null
  readonly wording?: ErrorWording
}

/** Always in the page so screen readers announce changes; empty means hidden. */
export function FormAlert({
  t,
  error,
  alertRef,
  field = null,
  wording,
}: FormAlertProps): ReactElement {
  let text: string | null = null
  if (error !== null) {
    text = field === null ? errorText(t, error, wording) : t(fieldErrorKey(field.field, field.rule))
  }
  return (
    <div ref={alertRef} role="alert" tabIndex={-1} className="alert">
      {text}
    </div>
  )
}

export const noticeError = (
  code: ErrorCode | null,
): Pick<ApiError, 'code' | 'retryAfterSeconds'> | null =>
  code === null ? null : { code, retryAfterSeconds: null }
