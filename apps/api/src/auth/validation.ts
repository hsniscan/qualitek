// Request body validation for registration and login (decision 0010 §2, §7). Problems name the
// field and the rule, never the value.
import {
  DISPLAY_NAME_FORBIDDEN,
  DISPLAY_NAME_LETTER_OR_DIGIT,
  DISPLAY_NAME_MAX,
  codePointLength,
  trimDisplayName,
} from '@qualitek/db/auth-rules'
import { z } from 'zod'

export const RULES = ['required', 'invalid', 'too_short', 'too_long', 'invalid_characters'] as const
export type Rule = (typeof RULES)[number]

export type Field = 'email' | 'displayName' | 'password' | 'locale'

export interface FieldProblem {
  readonly field: Field
  readonly rule: Rule
}

export type Validated<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly fields: readonly FieldProblem[] }

export const LOCALES = ['tr', 'en'] as const
export type Locale = (typeof LOCALES)[number]

export const EMAIL_MAX = 254
export const EMAIL_LOCAL_MAX = 64
export const PASSWORD_MIN_CODE_POINTS = 12
export const PASSWORD_MAX_BYTES = 256

const missingOrInvalid = (issue: { readonly input?: unknown }): Rule =>
  issue.input === undefined ? 'required' : 'invalid'

/** A string, or `required` when absent and `invalid` when of another type. */
const text = z.string({ error: missingOrInvalid })

/** Adds one issue whose message is the rule, when `rule` returns one. */
const ruled =
  <T>(rule: (value: T) => Rule | null) =>
  (value: T, ctx: z.RefinementCtx): void => {
    const found = rule(value)
    if (found !== null) ctx.addIssue({ code: 'custom', message: found })
  }

/** NUL cannot reach PostgreSQL text; a lone surrogate cannot be stored as typed. */
const unstorable = (value: string): boolean => value.includes('\u0000') || !value.isWellFormed()

export const trimAsciiWhitespace = (value: string): string =>
  value.replace(/^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/g, '')

/** Same acceptance as auth_email_ok; never lower-cased here (the database compares with lower()). */
export function emailRule(email: string): Rule | null {
  if (email === '') return 'required'
  if (!/^[!-~]+$/.test(email)) return 'invalid_characters'
  if (email.length > EMAIL_MAX) return 'too_long'
  const parts = email.split('@')
  if (parts.length !== 2) return 'invalid'
  const [local = '', domain = ''] = parts
  if (local === '' || domain === '') return 'invalid'
  return local.length > EMAIL_LOCAL_MAX ? 'too_long' : null
}

/** Exactly auth_register's rule (@qualitek/db/auth-rules), plus NUL and lone surrogates. */
function displayNameRule(name: string): Rule | null {
  if (unstorable(name)) return 'invalid_characters'
  if (name === '') return 'required'
  if (codePointLength(name) > DISPLAY_NAME_MAX) return 'too_long'
  if (DISPLAY_NAME_FORBIDDEN.test(name)) return 'invalid_characters'
  return DISPLAY_NAME_LETTER_OR_DIGIT.test(name) ? null : 'invalid'
}

const passwordBytes = (password: string): number =>
  Buffer.byteLength(password.normalize('NFC'), 'utf8')

function newPasswordRule(password: string): Rule | null {
  if (unstorable(password)) return 'invalid_characters'
  if (codePointLength(password.normalize('NFC')) < PASSWORD_MIN_CODE_POINTS) return 'too_short'
  return passwordBytes(password) > PASSWORD_MAX_BYTES ? 'too_long' : null
}

function loginPasswordRule(password: string): Rule | null {
  if (password === '') return 'required'
  if (unstorable(password)) return 'invalid_characters'
  return passwordBytes(password) > PASSWORD_MAX_BYTES ? 'too_long' : null
}

const email = text.transform(trimAsciiWhitespace).superRefine(ruled(emailRule))

const registerSchema = z.object({
  email,
  // NFC after trimming, as account and project names (decision 0011): one name, one string.
  displayName: text
    .transform(trimDisplayName)
    .transform((name) => name.normalize('NFC'))
    .superRefine(ruled(displayNameRule)),
  password: text.superRefine(ruled(newPasswordRule)),
  locale: z.enum(LOCALES, { error: missingOrInvalid }),
})

const loginSchema = z.object({
  email,
  password: text.superRefine(ruled(loginPasswordRule)),
})

export type RegisterInput = z.infer<typeof registerSchema>
export type LoginInput = z.infer<typeof loginSchema>

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function validate<T>(schema: z.ZodType<T>, input: unknown): Validated<T> {
  const parsed = schema.safeParse(isRecord(input) ? input : {}, { reportInput: false })
  if (parsed.success) return { ok: true, value: parsed.data }
  const seen = new Set<string>()
  const fields = parsed.error.issues.flatMap((issue): FieldProblem[] => {
    const field = String(issue.path[0]) as Field
    if (seen.has(field)) return []
    seen.add(field)
    const rule = (RULES as readonly string[]).includes(issue.message)
      ? (issue.message as Rule)
      : 'invalid'
    return [{ field, rule }]
  })
  return { ok: false, fields }
}

export const validateRegister = (input: unknown): Validated<RegisterInput> =>
  validate(registerSchema, input)

export const validateLogin = (input: unknown): Validated<LoginInput> => validate(loginSchema, input)
