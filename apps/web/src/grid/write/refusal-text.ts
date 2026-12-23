import type { Locale } from '../../messages.ts'
import type { CellCode, CellRule } from './cell-rule.ts'
import { editText } from './edit-text.ts'
import { writeMessages, type WriteMessageKey } from './messages-write.ts'

// From a code to a sentence (decision 0024, section 4). A code without one does not compile. The value
// that was refused is never repeated, and a field the person does not see is never named.

/** What becomes of a request, beside what is wrong with a value. */
export const WRITE_CODES = [
  'several_found',
  'link_mismatch',
  'key_taken',
  'record_gone',
  'forbidden',
  'version_conflict',
  'person_changed',
  'signed_out',
  'offline',
  'service_busy',
  'server_error',
  'program_error',
  'project_archived',
  'setup_pending',
  'type_not_ready',
] as const
export type WriteCode = (typeof WRITE_CODES)[number]
export type RefusalCode = CellCode | WriteCode

export interface RefusalContext {
  readonly locale: Locale
  readonly rule: CellRule
  /** What the column leads to, as the definition calls it; of a column of links, parties or people. */
  readonly target?: string
}

export interface Refusal {
  readonly text: string
  /** How it is written right; null where there is nothing to show. */
  readonly example: string | null
}

type Params = Readonly<Record<string, string>>

function fill(locale: Locale, key: WriteMessageKey, params: Params = {}): string {
  return writeMessages[locale][key].replace(
    /\{(\w+)\}/g,
    (whole, name: string) => params[name] ?? whole,
  )
}

const WRONG_TYPE: Readonly<Record<string, WriteMessageKey>> = {
  number: 'wrong_type_number',
  range: 'wrong_type_range',
  boolean: 'wrong_type_boolean',
}

type Key = WriteMessageKey | ((rule: CellRule) => WriteMessageKey)

const isText = ({ type }: CellRule): boolean => type === 'text' || type === 'long_text'

/** Codes that need no word of their own have the name of their sentence. */
const KEYS: Readonly<Record<RefusalCode, Key>> = {
  unknown_field: 'unknown_field',
  field_read_only: 'field_read_only',
  party_not_allowed: 'party_not_allowed',
  required: 'required',
  wrong_type: ({ type }) => WRONG_TYPE[type] ?? 'wrong_type_other',
  too_long: (rule) => (isText(rule) && rule.max !== undefined ? 'too_long' : 'too_long_plain'),
  pattern: 'pattern',
  too_small: ({ min }) => (min === undefined ? 'too_small_plain' : 'too_small'),
  too_large: ({ max }) => (max === undefined ? 'too_large_plain' : 'too_large'),
  too_many_decimals: ({ decimals }) => {
    if (decimals === undefined) return 'too_many_decimals_plain'
    return decimals === 0 ? 'no_decimals' : 'too_many_decimals'
  },
  invalid_date: 'invalid_date',
  unknown_option: 'unknown_option',
  inactive_option: 'inactive_option',
  duplicate: 'duplicate',
  too_many: 'too_many',
  link_not_found: 'link_not_found',
  link_malformed: 'link_malformed',
  slot_out_of_range: 'slot_out_of_range',
  party_unknown: 'party_unknown',
  user_unknown: 'user_unknown',
  invisible_character: 'invisible_character',
  key_empty: 'key_empty',
  key_too_long: 'key_too_long',
  not_supported: 'not_supported',
  closed_to_you: 'closed_to_you',
  dash_is_not_empty: 'dash_is_not_empty',
  ambiguous_option: 'ambiguous_option',
  ambiguous_number: 'ambiguous_number',
  several_found: 'several_found',
  link_mismatch: 'link_mismatch',
  key_taken: 'key_taken',
  record_gone: 'record_gone',
  forbidden: 'forbidden',
  version_conflict: 'version_conflict',
  person_changed: 'person_changed',
  signed_out: 'signed_out',
  offline: 'offline',
  service_busy: 'service_busy',
  server_error: 'server_error',
  program_error: 'program_error',
  project_archived: 'project_archived',
  setup_pending: 'setup_pending',
  type_not_ready: 'type_not_ready',
}

const SHOWN_WITH_EXAMPLE: ReadonlySet<RefusalCode> = new Set([
  'wrong_type',
  'invalid_date',
  'too_many_decimals',
  'ambiguous_number',
])

/** Of which one looks at the shape: what is typed is never in it. */
const SAMPLE = { day: '2026-11-30', whole: 12, part: 7.11, inch: 0.75, thousands: 12_000 } as const

function numberExample(code: RefusalCode, rule: CellRule, locale: Locale): string {
  const write = (value: number): string => editText(value, rule, locale)
  if (code === 'ambiguous_number') {
    return fill(locale, 'or', { one: write(SAMPLE.thousands), other: write(SAMPLE.whole) })
  }
  if (rule.unit === 'in') return fill(locale, 'or', { one: '3/4', other: write(SAMPLE.inch) })
  const { decimals = 2 } = rule
  return write(decimals === 0 ? SAMPLE.whole : Number(SAMPLE.part.toFixed(Math.min(decimals, 2))))
}

function exampleOf(code: RefusalCode, { rule, locale }: RefusalContext): string | null {
  if (!SHOWN_WITH_EXAMPLE.has(code)) return null
  switch (rule.type) {
    case 'number':
      return numberExample(code, rule, locale)
    case 'range':
      return editText({ from: 1, to: 5 }, rule, locale)
    case 'date': {
      const day = editText(SAMPLE.day, rule, locale)
      return fill(locale, 'or', { one: day, other: day.slice(0, 5) })
    }
    default:
      return null
  }
}

export function refusalText(code: RefusalCode, context: RefusalContext): Refusal {
  const { locale, rule, target = '' } = context
  const named = KEYS[code]
  const limit = (value: number | undefined): string =>
    value === undefined ? '' : editText(value, { type: 'number', required: false }, locale)
  const params = {
    target,
    min: limit(rule.min),
    max: limit(rule.max),
    decimals: limit(rule.decimals),
  }
  const example = exampleOf(code, context)
  return {
    text: fill(locale, typeof named === 'function' ? named(rule) : named, params),
    example: example === null ? null : fill(locale, 'example', { example }),
  }
}
