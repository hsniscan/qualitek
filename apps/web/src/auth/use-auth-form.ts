import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type {
  ApiError,
  ApiResult,
  ErrorCode,
  FieldError,
  FieldRule,
  FormField,
} from '../api/contract.ts'
import { markAuthDone, markAuthSubmit } from '../perf.ts'

// Submit flow shared by every form (login, register, company account, project): one request in
// flight at a time, local checks first, server field errors under their field, focus to the
// first problem.

export type FieldRules = Readonly<Partial<Record<FormField, FieldRule>>>

/** Server codes that point at one field without a field rule of their own. */
const CODE_FIELD: Readonly<Partial<Record<ErrorCode, FormField>>> = {
  email_taken: 'email',
  code_taken: 'code',
}

/**
 * Codes whose message is shown under their field instead of in the alert, when the form has that
 * field: "this code is taken" is about the code the user just typed, and nothing else failed.
 */
const INLINE_CODES: ReadonlySet<ErrorCode> = new Set(['code_taken'])

type FocusTarget = FormField | 'alert'

export interface FormTiming {
  readonly submit: () => void
  readonly done: () => void
}

const AUTH_TIMING: FormTiming = { submit: markAuthSubmit, done: markAuthDone }

export interface AuthForm {
  readonly pending: boolean
  /** For the alert; null when nothing failed or the failure is shown under a field. */
  readonly error: ApiError | null
  /** A field error the form has no field for (e.g. the hidden id): its text goes in the alert. */
  readonly alertField: FieldError | null
  readonly fieldRules: FieldRules
  /** Error codes shown under a field (code_taken under the code). */
  readonly fieldCodes: Readonly<Partial<Record<FormField, ErrorCode>>>
  readonly invalid: ReadonlySet<FormField>
  readonly alertRef: RefObject<HTMLDivElement | null>
  readonly fieldRef: (field: FormField) => (element: HTMLElement | null) => void
  readonly clearField: (field: FormField) => void
  readonly run: <T>(
    local: readonly FieldError[],
    send: () => Promise<ApiResult<T>>,
    onSuccess: (data: T) => void,
  ) => Promise<void>
}

const rulesOf = (errors: readonly FieldError[]): FieldRules =>
  Object.fromEntries(errors.map(({ field, rule }) => [field, rule]))

const without = <V>(
  record: Readonly<Partial<Record<FormField, V>>>,
  field: FormField,
): Readonly<Partial<Record<FormField, V>>> =>
  record[field] === undefined
    ? record
    : Object.fromEntries(Object.entries(record).filter(([key]) => key !== field))

export function useAuthForm(
  order: readonly FormField[],
  timing: FormTiming = AUTH_TIMING,
): AuthForm {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const [alertField, setAlertField] = useState<FieldError | null>(null)
  const [fieldRules, setFieldRules] = useState<FieldRules>({})
  const [fieldCodes, setFieldCodes] = useState<AuthForm['fieldCodes']>({})
  const [flagged, setFlagged] = useState<FormField | null>(null)
  const [focusRequest, setFocusRequest] = useState<{ target: FocusTarget } | null>(null)
  const inFlight = useRef(false)
  const fields = useRef(new Map<FormField, HTMLElement>())
  const alertRef = useRef<HTMLDivElement | null>(null)
  // A request can end (answer or timeout) after the form has left the screen: drop the result.
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (focusRequest === null) return
    const element =
      focusRequest.target === 'alert' ? alertRef.current : fields.current.get(focusRequest.target)
    element?.focus()
  }, [focusRequest])

  const fail = useCallback(
    (fieldErrors: readonly FieldError[], apiError: ApiError | null) => {
      const shown = fieldErrors.filter((e) => order.includes(e.field))
      const hidden = fieldErrors.find((e) => !order.includes(e.field)) ?? null
      const target = apiError === null ? undefined : CODE_FIELD[apiError.code]
      const pointed = target !== undefined && order.includes(target) ? target : undefined
      const inline = pointed !== undefined && apiError !== null && INLINE_CODES.has(apiError.code)
      const bad = new Set<FormField>(shown.map((e) => e.field))
      if (pointed !== undefined) bad.add(pointed)
      setFieldRules(rulesOf(shown))
      setFieldCodes(inline ? { [pointed]: apiError.code } : {})
      setFlagged(pointed ?? null)
      setError(inline ? null : apiError)
      setAlertField(shown.length === 0 ? hidden : null)
      setFocusRequest({ target: order.find((field) => bad.has(field)) ?? 'alert' })
    },
    [order],
  )

  const run = useCallback(
    async <T>(
      local: readonly FieldError[],
      send: () => Promise<ApiResult<T>>,
      onSuccess: (data: T) => void,
    ): Promise<void> => {
      if (inFlight.current) return
      if (local.length > 0) {
        fail(local, null)
        return
      }
      inFlight.current = true
      setPending(true)
      timing.submit()
      const result = await send()
      inFlight.current = false
      if (!mounted.current) return
      setPending(false)
      timing.done()
      if (result.ok) {
        onSuccess(result.data)
        return
      }
      fail(result.error.fields, result.error)
    },
    [fail, timing],
  )

  const clearField = useCallback((field: FormField) => {
    setFieldRules((rules) => without(rules, field))
    setFieldCodes((codes) => without(codes, field))
    setFlagged((current) => (current === field ? null : current))
  }, [])

  // One stable ref callback per field, so React does not detach and re-attach on each render.
  const refCallbacks = useRef(new Map<FormField, (element: HTMLElement | null) => void>())
  const fieldRef = useCallback((field: FormField) => {
    const cached = refCallbacks.current.get(field)
    if (cached !== undefined) return cached
    const callback = (element: HTMLElement | null): void => {
      if (element === null) fields.current.delete(field)
      else fields.current.set(field, element)
    }
    refCallbacks.current.set(field, callback)
    return callback
  }, [])

  const invalid = new Set<FormField>(Object.keys(fieldRules) as FormField[])
  if (flagged !== null) invalid.add(flagged)

  return {
    pending,
    error,
    alertField,
    fieldRules,
    fieldCodes,
    invalid,
    alertRef,
    fieldRef,
    clearField,
    run,
  }
}
