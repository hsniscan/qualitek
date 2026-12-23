import type { ReactElement, RefObject } from 'react'
import type { ApiError, ErrorCode, FieldError } from '../api/contract.ts'
import { errorKey, fieldErrorKey, type MessageKey, type Translate } from '../messages.ts'

const MINUTE = 60
const DAY = 24 * 60 * MINUTE

/** A form's own wording for a code whose general message would be vague there (limit_reached). */
export type ErrorWording = Readonly<Partial<Record<ErrorCode, MessageKey>>>

interface WaitText {
  readonly one: MessageKey
  readonly other: MessageKey
  /** What is counted: the name in the text and how many seconds it has. */
  readonly unit: 'minutes' | 'days'
  readonly seconds: number
}

/** Refusals that may say how long to wait. */
const WAIT_KEYS: Readonly<Partial<Record<ErrorCode, WaitText>>> = {
  too_many_attempts: {
    one: 'error_too_many_attempts_one',
    other: 'error_too_many_attempts_other',
    unit: 'minutes',
    seconds: MINUTE,
  },
  rate_limited: {
    one: 'error_rate_limited_one',
    other: 'error_rate_limited_other',
    unit: 'minutes',
    seconds: MINUTE,
  },
  trash_full: {
    one: 'error_trash_full_one',
    other: 'error_trash_full_other',
    unit: 'days',
    seconds: DAY,
  },
}

export function errorText(
  t: Translate,
  error: Pick<ApiError, 'code' | 'retryAfterSeconds'>,
  wording: ErrorWording = {},
): string {
  const wait = WAIT_KEYS[error.code]
  if (wait !== undefined && error.retryAfterSeconds !== null) {
    const n = Math.max(1, Math.ceil(error.retryAfterSeconds / wait.seconds))
    return t(n === 1 ? wait.one : wait.other, { [wait.unit]: n })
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
  let lines: readonly string[] = []
  if (error !== null) {
    lines = [
      field === null ? errorText(t, error, wording) : t(fieldErrorKey(field.field, field.rule)),
    ]
  }
  return <AlertBox lines={lines} alertRef={alertRef} />
}

/** The alert itself: one sentence as plain text, several as one line each, none hidden. */
export function AlertBox({
  lines,
  alertRef,
}: {
  readonly lines: readonly string[]
  readonly alertRef?: RefObject<HTMLDivElement | null> | undefined
}): ReactElement {
  return (
    <div ref={alertRef} role="alert" tabIndex={-1} className="alert">
      {lines.length <= 1 ? lines[0] : lines.map((line) => <div key={line}>{line}</div>)}
    </div>
  )
}

export const noticeError = (
  code: ErrorCode | null,
): Pick<ApiError, 'code' | 'retryAfterSeconds'> | null =>
  code === null ? null : { code, retryAfterSeconds: null }
