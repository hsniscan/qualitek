import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { ApiError, ApiResult, FieldError, FieldRule, FormField } from '../api/contract.ts'
import { markAuthDone, markAuthSubmit } from '../perf.ts'

// Submit flow shared by the login and register forms: one request in flight at a time,
// local checks first, server field errors under their field, focus to the first problem.

export type FieldRules = Readonly<Partial<Record<FormField, FieldRule>>>

/** Server codes that point at one field without a field rule of their own. */
const CODE_FIELD: Readonly<Partial<Record<ApiError['code'], FormField>>> = {
  email_taken: 'email',
}

type FocusTarget = FormField | 'alert'

export interface AuthForm {
  readonly pending: boolean
  readonly error: ApiError | null
  readonly fieldRules: FieldRules
  readonly invalid: ReadonlySet<FormField>
  readonly alertRef: RefObject<HTMLDivElement | null>
  readonly fieldRef: (field: FormField) => (element: HTMLElement | null) => void
  readonly clearField: (field: FormField) => void
  readonly run: (
    local: readonly FieldError[],
    send: () => Promise<ApiResult<AuthUser>>,
    onSuccess: (user: AuthUser) => void,
  ) => Promise<void>
}

const rulesOf = (errors: readonly FieldError[]): FieldRules =>
  Object.fromEntries(errors.map(({ field, rule }) => [field, rule]))

export function useAuthForm(order: readonly FormField[]): AuthForm {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const [fieldRules, setFieldRules] = useState<FieldRules>({})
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
      const pointed = apiError === null ? undefined : CODE_FIELD[apiError.code]
      const bad = new Set<FormField>(fieldErrors.map((e) => e.field))
      if (pointed !== undefined) bad.add(pointed)
      setFieldRules(rulesOf(fieldErrors))
      setFlagged(pointed ?? null)
      setError(apiError)
      setFocusRequest({ target: order.find((field) => bad.has(field)) ?? 'alert' })
    },
    [order],
  )

  const run = useCallback<AuthForm['run']>(
    async (local, send, onSuccess) => {
      if (inFlight.current) return
      if (local.length > 0) {
        fail(local, null)
        return
      }
      inFlight.current = true
      setPending(true)
      markAuthSubmit()
      const result = await send()
      inFlight.current = false
      if (!mounted.current) return
      setPending(false)
      markAuthDone()
      if (result.ok) {
        onSuccess(result.data)
        return
      }
      fail(result.error.fields, result.error)
    },
    [fail],
  )

  const clearField = useCallback((field: FormField) => {
    setFieldRules((rules) => {
      if (rules[field] === undefined) return rules
      return Object.fromEntries(Object.entries(rules).filter(([key]) => key !== field))
    })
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

  return { pending, error, fieldRules, invalid, alertRef, fieldRef, clearField, run }
}
