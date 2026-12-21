import type { FieldError } from '../api/contract.ts'

// Light checks for instant feedback; the server is the authority (decision 0011, section 2).
// The full label rule (forbidden characters, a letter or digit) lives in db/src/auth-rules.ts and
// is applied by the API: the web bundle does not depend on @qualitek/db, so only the two rules a
// person meets while typing are repeated here.

/** Longest company account and project name, in code points (decision 0011, section 2). */
export const NAME_MAX = 120

/** The stored project code: an ASCII capital or digit, then up to 19 of those, `_` or `-`. */
export const PROJECT_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,19}$/

/** ASCII spaces at both ends, as the database trims labels. */
const trimSpaces = (value: string): string => value.replace(/^ +| +$/g, '')

// eslint-disable-next-line @typescript-eslint/no-misused-spread -- code points are what is counted
const codePoints = (value: string): number => [...value].length

export function nameError(value: string): FieldError | null {
  const name = trimSpaces(value)
  if (name === '') return { field: 'name', rule: 'required' }
  if (codePoints(name) > NAME_MAX) return { field: 'name', rule: 'too_long' }
  return null
}

/** Trimmed, ASCII letters in capitals; every other character stays (Turkish i stays i). */
export const normaliseCode = (value: string): string =>
  value.trim().replace(/[a-z]/g, (letter) => letter.toUpperCase())

/** The code as sent: null when left empty. */
export const codeToSend = (value: string): string | null => {
  const code = normaliseCode(value)
  return code === '' ? null : code
}

export function codeError(value: string): FieldError | null {
  const code = codeToSend(value)
  return code === null || PROJECT_CODE_PATTERN.test(code)
    ? null
    : { field: 'code', rule: 'invalid' }
}

export function timezoneError(value: string): FieldError | null {
  return value.trim() === '' ? { field: 'timezone', rule: 'required' } : null
}

const present = (errors: readonly (FieldError | null)[]): readonly FieldError[] =>
  errors.filter((error): error is FieldError => error !== null)

export const checkAccount = (name: string): readonly FieldError[] => present([nameError(name)])

export const checkProject = (input: {
  readonly name: string
  readonly code: string
  readonly timezone: string
}): readonly FieldError[] =>
  present([nameError(input.name), codeError(input.code), timezoneError(input.timezone)])
