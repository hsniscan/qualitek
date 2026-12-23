import { checkValue, cleanText, foldKey, LIMITS } from '@qualitek/engine/records'
import type { Locale } from '../../messages.ts'
import { fieldOf, type CellCode, type CellRule } from './cell-rule.ts'
import { matchOptions } from './match-options.ts'
import { readDay } from './read-day.ts'
import { readNumber, readRange } from './read-number.ts'

// From what somebody typed or pasted to the value of the cell (decision 0024, section 2): the one place
// where text becomes a value. It looks at no clock and asks nobody; whether the value may be stored is
// said by the check of the server itself (checkValue), so that both always say the same.

/** As a request carries it. */
export type CellValue =
  string | number | boolean | readonly string[] | { readonly from: number; readonly to: number }

export type ReadCell =
  /** Null: the cell is emptied. */
  | { readonly kind: 'value'; readonly value: CellValue | null }
  /** A record, a party or a person: the server knows who is meant. */
  | { readonly kind: 'lookup'; readonly text: string }
  | { readonly kind: 'refused'; readonly code: CellCode }

export interface ReadContext {
  readonly locale: Locale
  /** The day it is in the project, `YYYY-MM-DD`; not the one of this computer. */
  readonly today: string
  /** What the cell has: an option that is out of use stays where it already is. */
  readonly now?: CellValue
}

type Raw = { readonly raw: CellValue } | { readonly code: CellCode }

const refused = (code: CellCode): ReadCell => ({ kind: 'refused', code })

/** Drawn as nothing: pasted along with a number or a name, and no part of either. */
const UNSEEN = /[\p{Default_Ignorable_Code_Point}\p{Cc}\u2800]/gu
/** What people put into an empty cell of a worksheet. */
const DASHES = /^[-\u2010-\u2015\u2212]+$/u

const LOOKED_UP: ReadonlySet<string> = new Set(['link', 'party', 'user'])
/** Nothing is typed into these: a file is chosen, and the rest comes from other records. */
const NOT_YET: ReadonlySet<string> = new Set(['file', 'photo', 'drawing', 'location', 'table'])

const YES: ReadonlySet<string> = new Set(['evet', 'e', 'yes', 'y', 'true', 'doğru', '1'])
const NO: ReadonlySet<string> = new Set(
  ['hayır', 'h', 'no', 'n', 'false', 'yanlış', '0'].map(foldKey),
)

function readYesNo(text: string): Raw {
  const word = foldKey(text)
  if (YES.has(word)) return { raw: true }
  return NO.has(word) ? { raw: false } : { code: 'wrong_type' }
}

function readOption(
  text: string,
  { options = [] }: CellRule,
): { readonly id: string } | { readonly code: CellCode } {
  const [first, ...others] = matchOptions(options, text)
  if (first === undefined) return { code: 'unknown_option' }
  return others.length > 0 ? { code: 'ambiguous_option' } : { id: first.id }
}

function readChoice(text: string, rule: CellRule): Raw {
  if (rule.many !== true) {
    const one = readOption(text, rule)
    return 'code' in one ? one : { raw: one.id }
  }
  // An option may have a comma in its own name.
  const whole = readOption(text, rule)
  if ('id' in whole) return { raw: [whole.id] }
  // Several stand on lines of their own or between semicolons; commas count where there is neither.
  const read = text
    .split(/[;\n]/u.test(text) ? /[;\n]/u : ',')
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .map((part) => readOption(part, rule))
  const wrong = read.find((one) => 'code' in one)
  if (wrong !== undefined) return wrong
  return { raw: read.flatMap((one) => ('id' in one ? [one.id] : [])) }
}

function readTyped(text: string, rule: CellRule, { locale, today }: ReadContext): Raw {
  switch (rule.type) {
    case 'number': {
      const read = readNumber(text, rule.unit, locale)
      return 'code' in read ? read : { raw: read.value }
    }
    case 'range': {
      const read = readRange(text, rule.unit, locale)
      return 'code' in read ? read : { raw: read }
    }
    case 'date': {
      const day = readDay(text, today)
      return day === null ? { code: 'invalid_date' } : { raw: day }
    }
    case 'boolean':
      return readYesNo(text)
    case 'choice':
      return readChoice(text, rule)
    default:
      // A moment is written with its zone or not at all: checked below.
      return { raw: text }
  }
}

/** One line of what can be seen; line ends stay apart as the lists of a worksheet cell do. */
const visible = (text: string): string =>
  cleanText(cleanText(text).replace(UNSEEN, (sign) => (sign === '\n' ? sign : ''))).replace(
    / {2,}/gu,
    ' ',
  )

const emptied = ({ required }: CellRule): ReadCell =>
  required ? refused('required') : { kind: 'value', value: null }

function readText(text: string, rule: CellRule): ReadCell {
  const field = fieldOf(rule)
  if (field === null) return refused('field_read_only')
  const checked = checkValue(field, text, undefined)
  if ('code' in checked) return refused(checked.code)
  return checked.value === null
    ? emptied(rule)
    : { kind: 'value', value: checked.value as CellValue }
}

function lookUp(text: string): ReadCell {
  return text.includes('\n') ? refused('link_not_found') : { kind: 'lookup', text }
}

/** Longer than anything a cell of this kind can say: asked before the text is worked on. */
const isTooLong = (text: string): boolean => text.length > LIMITS.text * LIMITS.untrimmed

export function readCell(text: string, rule: CellRule, context: ReadContext): ReadCell {
  const { type } = rule
  if (type === 'text' || type === 'long_text') return readText(text, rule)
  if (NOT_YET.has(type)) return refused('not_supported')
  const isLookedUp = LOOKED_UP.has(type)
  const field = fieldOf(rule)
  if (field === null && !isLookedUp) return refused('field_read_only')
  if (isTooLong(text)) return refused('too_long')
  const seen = visible(text)
  if (seen === '') return emptied(rule)
  const isDash = DASHES.test(seen) && matchOptions(rule.options ?? [], seen).length === 0
  if (isDash) return refused('dash_is_not_empty')
  if (field === null) return lookUp(seen)
  const read = readTyped(seen, rule, context)
  if ('code' in read) return refused(read.code)
  const checked = checkValue(field, read.raw, context.now)
  if ('code' in checked) return refused(checked.code)
  return checked.value === null
    ? emptied(rule)
    : { kind: 'value', value: checked.value as CellValue }
}
