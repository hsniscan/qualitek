// The auth HTTP contract shared with apps/api (decision 0010, section 8). Lists, not prose:
// the messages test iterates them so every code and field/rule pair has a label in tr and en.

export const SERVER_ERROR_CODES = [
  'validation_failed',
  'invalid_request',
  'registration_disabled',
  'email_taken',
  'too_many_attempts',
  'invalid_credentials',
  'not_authenticated',
  'origin_rejected',
  'payload_too_large',
  'unsupported_media_type',
  'service_busy',
  'internal_error',
  'not_found',
] as const

/** Codes the page produces itself: no response at all, or a response it cannot read. */
export const CLIENT_ERROR_CODES = ['network_error', 'unknown_error'] as const

export type ServerErrorCode = (typeof SERVER_ERROR_CODES)[number]
export type ErrorCode = ServerErrorCode | (typeof CLIENT_ERROR_CODES)[number]

export const FORM_FIELDS = ['email', 'displayName', 'password', 'locale'] as const
export type FormField = (typeof FORM_FIELDS)[number]

export const FIELD_RULES = [
  'required',
  'invalid',
  'too_short',
  'too_long',
  'invalid_characters',
] as const
export type FieldRule = (typeof FIELD_RULES)[number]

export interface FieldError {
  readonly field: FormField
  readonly rule: FieldRule
}

export interface ApiError {
  readonly code: ErrorCode
  readonly fields: readonly FieldError[]
  readonly retryAfterSeconds: number | null
}

export type ApiResult<T> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: ApiError }

export const isServerErrorCode = (code: string): code is ServerErrorCode =>
  (SERVER_ERROR_CODES as readonly string[]).includes(code)

export const isFormField = (field: string): field is FormField =>
  (FORM_FIELDS as readonly string[]).includes(field)

export const isFieldRule = (rule: string): rule is FieldRule =>
  (FIELD_RULES as readonly string[]).includes(rule)
