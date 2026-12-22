import type { FieldError, FormField } from '../api/contract.ts'
import type { Locale } from '../messages.ts'

// Instant feedback only: the server stays the authority (decision 0010, sections 2 and 7).
// The email is never lower-cased and the password never trimmed or normalised before sending.

export const PASSWORD_MIN_CODE_POINTS = 12
export const PASSWORD_MAX_UTF8_BYTES = 256

const ASCII_SPACE_EDGES = /^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/g

export const trimAsciiSpace = (value: string): string => value.replace(ASCII_SPACE_EDGES, '')

export interface LoginInput {
  readonly email: string
  readonly password: string
}

export interface RegisterInput extends LoginInput {
  readonly displayName: string
  readonly locale: Locale
}

export function emailError(raw: string): FieldError | null {
  const email = trimAsciiSpace(raw)
  if (email === '') return { field: 'email', rule: 'required' }
  const atSigns = email.split('@').length - 1
  if (atSigns !== 1 || /\s/.test(email)) return { field: 'email', rule: 'invalid' }
  return null
}

function newPasswordError(password: string): FieldError | null {
  if (password === '') return { field: 'password', rule: 'required' }
  const normalized = password.normalize('NFC')
  if (Array.from(normalized).length < PASSWORD_MIN_CODE_POINTS) {
    return { field: 'password', rule: 'too_short' }
  }
  if (new TextEncoder().encode(normalized).length > PASSWORD_MAX_UTF8_BYTES) {
    return { field: 'password', rule: 'too_long' }
  }
  return null
}

const required = (field: FormField, value: string): FieldError | null =>
  value === '' ? { field, rule: 'required' } : null

const present = (errors: readonly (FieldError | null)[]): readonly FieldError[] =>
  errors.filter((error): error is FieldError => error !== null)

export function checkLogin(input: LoginInput): readonly FieldError[] {
  return present([emailError(input.email), required('password', input.password)])
}

export function checkRegister(input: RegisterInput): readonly FieldError[] {
  return present([
    required('displayName', input.displayName.trim()),
    emailError(input.email),
    newPasswordError(input.password),
  ])
}
