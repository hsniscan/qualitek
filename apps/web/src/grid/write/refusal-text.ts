import type { Locale } from '../../messages.ts'
import { READER_CODES, type CellCode, type CellRule } from './cell-rule.ts'
import { editText } from './edit-text.ts'
import { writeMessages, type WriteMessageKey } from './messages-write.ts'

// From a code to a sentence (decision 0024, section 4). A code without one does not compile. The value
// that was refused is never repeated, and a field the person does not see is never named.

/** What becomes of a request, beside what is wrong with a value. */
export const WRITE_CODES = [
  'left_open',
  'came_back',
  'place_renamed',
  'several_found',
  'elsewhere',
  'ground_left',
  'lookup_closed',
  'shares_with_all',
  'link_mismatch',
  'key_taken',
  'too_many_dependents',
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
  /** What the column is called; of a column of links, parties or people. */
  readonly target?: string
  /** What the cell is called that says among which records its own is looked for. */
  readonly ground?: string
}

export interface Refusal {
  readonly text: string
  /** How it is written right; null where there is nothing to show. */
  readonly example: string | null
}

type Params = Readonly<Record<string, string>>

function fill(locale: Locale, key: WriteMessageKey, params: Params = {}): string {
  const text = writeMessages[locale][key].replace(
    /\{(\w+)\}/g,
    (whole, name: string) => params[name] ?? whole,
  )
  // Of a column that this table has not: the sentence begins without it.
  if (params['target'] !== '' || !text.startsWith(': ')) return text
  return `${text.charAt(2).toLocaleUpperCase(locale)}${text.slice(3)}`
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
  text_left: 'text_left',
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
  other_unit: ({ unit }) => (unit === undefined ? 'no_unit' : 'other_unit'),
  improper_fraction: 'improper_fraction',
  fraction_does_not_fit: ({ decimals }) => {
    if (decimals === undefined) return 'fraction_does_not_end'
    return decimals === 0 ? 'no_decimals' : 'fraction_does_not_fit'
  },
  left_open: 'left_open',
  came_back: 'came_back',
  place_renamed: 'place_renamed',
  several_found: 'several_found',
  elsewhere: 'elsewhere',
  ground_left: 'ground_left',
  lookup_closed: 'lookup_closed',
  shares_with_all: 'shares_with_all',
  link_mismatch: 'link_mismatch',
  key_taken: 'key_taken',
  too_many_dependents: 'too_many_dependents',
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

/** Whether a code of the server is one of these. */
export const isRefusalCode = (code: string): code is RefusalCode => Object.hasOwn(KEYS, code)

const SHOWN_WITH_EXAMPLE: ReadonlySet<RefusalCode> = new Set([
  'wrong_type',
  'invalid_date',
  'too_many_decimals',
  ...READER_CODES.filter((code) => code !== 'dash_is_not_empty' && code !== 'ambiguous_option'),
])

/** Of which one looks at the shape: what is typed is never in it. */
const SAMPLE = {
  ...{ day: '2026-11-30', whole: 12, part: 7.11 },
  ...{ thousand: 1250, small: 1.25, inch: 0.75, halfInch: 0.5, mixedInch: 1.5 },
} as const

function numberExample(code: RefusalCode, rule: CellRule, locale: Locale): string {
  const { decimals = 2, unit } = rule
  const write = (value: number): string =>
    editText(Number(value.toFixed(Math.min(decimals, 2))), rule, locale)
  const or = (one: string, other: string): string => fill(locale, 'or', { one, other })
  const isThousandTooLarge = rule.max !== undefined && rule.max < SAMPLE.thousand
  if (decimals === 0) {
    return write(
      code === 'ambiguous_number' && !isThousandTooLarge ? SAMPLE.thousand : SAMPLE.whole,
    )
  }
  switch (code) {
    case 'ambiguous_number':
      // one that is refused in turn is no example
      if (isThousandTooLarge) return write(SAMPLE.small)
      return or(write(SAMPLE.thousand), write(SAMPLE.small))
    case 'improper_fraction':
      return or('1 1/2', write(SAMPLE.mixedInch))
    case 'fraction_does_not_fit':
      return write(SAMPLE.inch)
    default:
  }
  if (unit !== 'in') return write(SAMPLE.part)
  return decimals === 1
    ? or('1/2, 1 1/2', write(SAMPLE.halfInch))
    : or('3/4, 1 1/2', write(SAMPLE.inch))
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
  const { locale, rule, target = '', ground = '' } = context
  const named = KEYS[code]
  const limit = (value: number | undefined): string =>
    value === undefined ? '' : editText(value, { type: 'number', required: false }, locale)
  const params = {
    target,
    ground,
    unit: rule.unit ?? '',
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
