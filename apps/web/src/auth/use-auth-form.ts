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
  party_name_taken: 'name',
  template_name_taken: 'name',
}

/**
 * Codes whose message is shown under their field instead of in the alert, when the form has that
 * field: "this code is taken" is about the code the user just typed, and nothing else failed.
 */
const INLINE_CODES: ReadonlySet<ErrorCode> = new Set([
  'code_taken',
  'party_name_taken',
  'template_name_taken',
])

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

/** What the form shows about its last failure. */
interface Shown {
  readonly error: ApiError | null
  readonly alertField: FieldError | null
  readonly fieldRules: FieldRules
  readonly fieldCodes: AuthForm['fieldCodes']
  readonly flagged: FormField | null
}

const NOTHING: Shown = {
  error: null,
  alertField: null,
  fieldRules: {},
  fieldCodes: {},
  flagged: null,
}

/** Splits a failure into what goes under a field, what goes in the alert, and what gets focus. */
function describe(
  order: readonly FormField[],
  fieldErrors: readonly FieldError[],
  apiError: ApiError | null,
): { readonly shown: Shown; readonly focus: FocusTarget } {
  const own = fieldErrors.filter((e) => order.includes(e.field))
  const hidden = fieldErrors.find((e) => !order.includes(e.field)) ?? null
  const target = apiError === null ? undefined : CODE_FIELD[apiError.code]
  const pointed = target !== undefined && order.includes(target) ? target : undefined
  const inline = pointed !== undefined && apiError !== null && INLINE_CODES.has(apiError.code)
  const bad = new Set<FormField>(own.map((e) => e.field))
  if (pointed !== undefined) bad.add(pointed)
  return {
    shown: {
      error: inline ? null : apiError,
      alertField: own.length === 0 ? hidden : null,
      fieldRules: rulesOf(own),
      fieldCodes: inline ? { [pointed]: apiError.code } : {},
      flagged: pointed ?? null,
    },
    focus: order.find((field) => bad.has(field)) ?? 'alert',
  }
}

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
  /** A failure from before this form was on screen (an install started on another page). */
  initial: ApiError | null = null,
): AuthForm {
  const [pending, setPending] = useState(false)
  const [start] = useState(() =>
    initial === null ? null : describe(order, initial.fields, initial),
  )
  const [shown, setShown] = useState<Shown>(start?.shown ?? NOTHING)
  const [focusRequest, setFocusRequest] = useState<{ target: FocusTarget } | null>(
    start === null ? null : { target: start.focus },
  )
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
      const described = describe(order, fieldErrors, apiError)
      setShown(described.shown)
      setFocusRequest({ target: described.focus })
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
        // A form that stays on screen (installing on the project page) drops its old message.
        setShown(NOTHING)
        onSuccess(result.data)
        return
      }
      fail(result.error.fields, result.error)
    },
    [fail, timing],
  )

  const clearField = useCallback((field: FormField) => {
    setShown((current) => ({
      ...current,
      fieldRules: without(current.fieldRules, field),
      fieldCodes: without(current.fieldCodes, field),
      flagged: current.flagged === field ? null : current.flagged,
    }))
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

  const { error, alertField, fieldRules, fieldCodes, flagged } = shown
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
