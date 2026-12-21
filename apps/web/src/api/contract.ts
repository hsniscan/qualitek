// The HTTP contract shared with apps/api: auth (decision 0010, section 8) and company accounts and
// projects (decision 0011, section 6). Lists, not prose: the messages test iterates them so every
// code and every field/rule pair the server can send has a label in tr and en.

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
  'forbidden',
  'conflict',
  'code_taken',
  'limit_reached',
] as const

/** Codes the page produces itself: no response at all, or a response it cannot read. */
export const CLIENT_ERROR_CODES = ['network_error', 'unknown_error'] as const

export type ServerErrorCode = (typeof SERVER_ERROR_CODES)[number]
export type ErrorCode = ServerErrorCode | (typeof CLIENT_ERROR_CODES)[number]

export const AUTH_FORM_FIELDS = ['email', 'displayName', 'password', 'locale'] as const
export const PROJECT_FORM_FIELDS = ['id', 'name', 'code', 'timezone'] as const
export const FORM_FIELDS = [...AUTH_FORM_FIELDS, ...PROJECT_FORM_FIELDS] as const
export type FormField = (typeof FORM_FIELDS)[number]

export const FIELD_RULES = [
  'required',
  'invalid',
  'too_short',
  'too_long',
  'invalid_characters',
] as const
export type FieldRule = (typeof FIELD_RULES)[number]

/**
 * The rules each field can come back with. The auth fields keep the full set they had in 3a;
 * the account and project fields only the pairs decision 0011 lists. Any other pair is dropped
 * when an answer is read, so it can never reach the screen with a made-up text.
 */
export const FIELD_RULES_OF: Readonly<Record<FormField, readonly FieldRule[]>> = {
  email: FIELD_RULES,
  displayName: FIELD_RULES,
  password: FIELD_RULES,
  locale: FIELD_RULES,
  id: ['invalid'],
  name: ['required', 'too_long', 'invalid_characters'],
  code: ['invalid'],
  timezone: ['required', 'invalid'],
}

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

/** Whether the contract can send this rule for this field. */
export const isKnownFieldError = (field: FormField, rule: FieldRule): boolean =>
  FIELD_RULES_OF[field].includes(rule)
