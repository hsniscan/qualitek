// Request bodies of account and project creation (decision 0011 §2, §6). Problems name the field
// and the rule, never the value. The name rule is the database's label rule
// (@qualitek/db/auth-rules), so a name accepted here is accepted there.
import {
  ACCOUNT_NAME_MAX,
  LABEL_FORBIDDEN,
  LABEL_LETTER_OR_DIGIT,
  PROJECT_NAME_MAX,
  codePointLength,
  normaliseProjectCode,
  projectCodeAccepted,
  trimLabel,
} from '@qualitek/db/auth-rules'
import { canonicalTimeZone } from '@qualitek/db/time-zones'
import { z } from 'zod'
import { parseId } from './ids.ts'

export const RULES = ['required', 'invalid', 'too_long', 'invalid_characters'] as const
export type Rule = (typeof RULES)[number]

export type Field =
  | 'id'
  | 'name'
  | 'code'
  | 'timezone'
  // People and invitations (decision 0013 §12, people/input.ts).
  | 'kind'
  | 'email'
  | 'roleKeys'
  | 'partyId'

export interface FieldProblem {
  readonly field: Field
  readonly rule: Rule
}

export type Validated<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly fields: readonly FieldProblem[] }

/** Longest time zone name the API passes on; the database decides whether it exists. */
export const TIMEZONE_MAX = 64
const TIMEZONE_SHAPE = /^[A-Za-z0-9_+\-/]+$/

/** Absent or null is `required`; another type gets `otherwise`. */
const missingOr =
  (otherwise: Rule) =>
  (issue: { readonly input?: unknown }): Rule =>
    issue.input === undefined || issue.input === null ? 'required' : otherwise

const ruled =
  <T>(rule: (value: T) => Rule | null) =>
  (value: T, ctx: z.RefinementCtx): void => {
    const found = rule(value)
    if (found !== null) ctx.addIssue({ code: 'custom', message: found })
  }

/** NUL cannot reach PostgreSQL text; a lone surrogate cannot be stored as typed. */
const unstorable = (value: string): boolean => value.includes('\u0000') || !value.isWellFormed()

/**
 * The label rule after trimming ASCII spaces. A name without any letter or digit is reported as
 * `invalid_characters`: decision 0011 §6 lists only required, too_long and invalid_characters for
 * names.
 */
export const labelRule =
  (max: number) =>
  (name: string): Rule | null => {
    if (unstorable(name)) return 'invalid_characters'
    if (name === '') return 'required'
    if (codePointLength(name) > max) return 'too_long'
    if (LABEL_FORBIDDEN.test(name)) return 'invalid_characters'
    return LABEL_LETTER_OR_DIGIT.test(name) ? null : 'invalid_characters'
  }

/** NFC, so a name typed as composed or decomposed characters is stored as one string. */
const composed = (value: string): string => value.normalize('NFC')

const label = (max: number): z.ZodType<string> =>
  z
    // A name is never `invalid` (decision 0011 §6): any other type is invalid_characters.
    .string({ error: missingOr('invalid_characters') })
    .transform(trimLabel)
    .transform(composed)
    .superRefine(ruled(labelRule(max)))

/** Any value; `invalid` unless it is a UUID string, which is lower-cased. */
const id = z.unknown().transform((value, ctx): string => {
  const parsed = parseId(value)
  if (parsed === null) {
    ctx.addIssue({ code: 'custom', message: 'invalid' })
    return z.NEVER
  }
  return parsed
})

/**
 * Optional short code: absent, null, or a string. ASCII spaces trimmed, empty means none, ASCII
 * letters upper-cased, then the database's pattern. `default` makes the key optional: in zod 4 a
 * transform alone is required when the key is absent.
 */
const code = z
  .unknown()
  .transform((value, ctx): string | null => {
    if (value === null) return null
    if (typeof value !== 'string') {
      ctx.addIssue({ code: 'custom', message: 'invalid' })
      return z.NEVER
    }
    const trimmed = trimLabel(value)
    if (trimmed === '') return null
    const normalised = normaliseProjectCode(trimmed)
    if (!projectCodeAccepted(normalised)) {
      ctx.addIssue({ code: 'custom', message: 'invalid' })
      return z.NEVER
    }
    return normalised
  })
  .default(null)

/** After the shape check, a legacy name browsers still report becomes its canonical name. */
/** Which day it is somewhere is worked out here too, not only in the database (clockAt of the engine). */
function isKnownZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

const timezone = z
  .string({ error: missingOr('invalid') })
  .superRefine(
    ruled((value: string): Rule | null => {
      if (value === '') return 'required'
      const isName = value.length <= TIMEZONE_MAX && TIMEZONE_SHAPE.test(value)
      return isName && isKnownZone(canonicalTimeZone(value)) ? null : 'invalid'
    }),
  )
  .transform(canonicalTimeZone)

const accountSchema = z.object({ id, name: label(ACCOUNT_NAME_MAX) })

const projectSchema = z.object({ id, name: label(PROJECT_NAME_MAX), code, timezone })

/** The same number as in the check of account_template.name (0042). */
const TEMPLATE_NAME_MAX = 120
const templateName = z.object({ name: label(TEMPLATE_NAME_MAX) })
const templateSchema = templateName.extend({ id })

export interface TemplateRenameInput {
  readonly name: string
}

export interface TemplateSaveInput extends TemplateRenameInput {
  readonly id: string
}

export interface AccountCreateInput {
  readonly id: string
  readonly name: string
}

export interface ProjectCreateInput {
  readonly id: string
  readonly name: string
  readonly code: string | null
  readonly timezone: string
}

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

export const validateAccountCreate = (input: unknown): Validated<AccountCreateInput> =>
  validate(accountSchema, input)

export const validateTemplateSave = (input: unknown): Validated<TemplateSaveInput> =>
  validate(templateSchema, input)

export const validateTemplateRename = (input: unknown): Validated<TemplateRenameInput> =>
  validate(templateName, input)

export const validateProjectCreate = (input: unknown): Validated<ProjectCreateInput> =>
  validate(projectSchema, input)
