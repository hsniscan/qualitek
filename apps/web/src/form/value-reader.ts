import { checkText, LIMITS, numberProblem, type FieldCode } from '@qualitek/engine/form'
import { errorText } from '../auth/FormAlert.tsx'
import { SERVER_ERROR_CODES, type ErrorCode } from '../api/contract.ts'
import { translator, type Locale } from '../messages.ts'
import { formText, type FormMessageKey } from './messages-form.ts'
import type { ValueRule } from './types.ts'

// The one place where the window meets the reader of a cell (decision 0024; grid/write/, 6-3b-1). Until
// it is here, a plain number and a text are read below and checked by the engine; with it, readText is
// readCell and refusalText is the function of that name, and only saveText stays. Then a fraction, a
// unit and a number that can be read in two ways are understood here as they are in the table.

export type ReadValue =
  /** Null: the field is empty. */
  { readonly value: string | number | null } | { readonly code: string }

const PLAIN_NUMBER = /^-?\d+(?:[.,]\d+)?$/u

function readNumber(text: string, { min, max, decimals }: ValueRule): ReadValue {
  if (!PLAIN_NUMBER.test(text)) return { code: 'wrong_type' }
  const value = Number(text.replace(',', '.'))
  const rules = { min: min ?? null, max: max ?? null, decimals: decimals ?? null }
  const code = numberProblem(value, rules)
  return code === null ? { value } : { code }
}

function readWords(text: string, rule: ValueRule): ReadValue {
  const type = rule.type === 'long_text' ? 'long_text' : 'text'
  const max = rule.max ?? (type === 'text' ? LIMITS.text : LIMITS.longText)
  const pattern = rule.pattern === undefined ? null : new RegExp(rule.pattern, 'u')
  const read = checkText(text, { type, max, inKey: rule.inKey === true, pattern })
  return 'code' in read ? read : { value: read.text }
}

export function readText(text: string, rule: ValueRule): ReadValue {
  const bare = text.trim()
  if (bare === '') return rule.required ? { code: 'required' } : { value: null }
  return rule.type === 'number' ? readNumber(bare, rule) : readWords(text, rule)
}

const KEYS: Readonly<Partial<Record<FieldCode, FormMessageKey>>> = {
  required: 'required',
  wrong_type: 'wrong_type',
  too_small: 'too_small',
  too_large: 'too_large',
  too_many_decimals: 'too_many_decimals',
  too_long: 'too_long',
  invisible_character: 'invisible_character',
}

const isKnown = (code: string): code is keyof typeof KEYS => Object.hasOwn(KEYS, code)

/** What is wrong with a value, said to whoever typed it. The value itself is not repeated. */
export function refusalText(code: string, rule: ValueRule, locale: Locale): string {
  const isOf = rule.type === 'number' || !['wrong_type', 'too_small', 'too_large'].includes(code)
  const key = isKnown(code) && isOf ? KEYS[code] : undefined
  const limit = (value: number | undefined): string =>
    value === undefined ? '' : new Intl.NumberFormat(locale).format(value)
  return formText(locale, key ?? 'not_accepted', {
    min: limit(rule.min),
    max: limit(rule.max),
    decimals: limit(rule.decimals),
  })
}

const isServerCode = (code: string): code is ErrorCode =>
  (SERVER_ERROR_CODES as readonly string[]).includes(code) || code === 'network_error'

/** Why a record was not saved, where it is not about one field of the window. */
export function saveText(code: string, locale: Locale): string {
  if (code === 'id_taken') return formText(locale, 'id_taken')
  if (!isServerCode(code)) return formText(locale, 'not_saved')
  return errorText(translator(locale), { code, retryAfterSeconds: null })
}
