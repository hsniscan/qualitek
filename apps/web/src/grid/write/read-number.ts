import { foldKey } from '@qualitek/engine/records'
import type { Locale } from '../../messages.ts'

// Numbers as people type them, and as another program puts them on the clipboard (decision 0024,
// section 2). Nothing is guessed: a text that could be two numbers is refused.

export type NumberCode = 'ambiguous_number' | 'wrong_type' | 'too_many_decimals'
export type ReadNumber = { readonly value: number } | { readonly code: NumberCode }

const WRONG: ReadNumber = { code: 'wrong_type' }
/** JSON and the language keep this many digits of any number. */
const DIGITS = 15

const INCH = 'in'
const PERCENT = '%'
/** Beside its own name, how an inch is written. */
const INCH_SIGNS = [
  '"',
  '\u201d',
  '\u2033',
  "''",
  '\u2032\u2032',
  '\u2019\u2019',
  'inch',
  'inç',
  'in.',
  INCH,
]

/** A phone turns 1/2 into one letter. */
const FRACTION_LETTERS: Readonly<Record<string, string>> = {
  '½': '1/2',
  '¼': '1/4',
  '¾': '3/4',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
}

/** The text without the unit of the column, which may stand after the number and need not. */
function withoutUnit(text: string, unit: string | undefined): string {
  if (unit === undefined) return text
  if (unit === PERCENT) return text.replace(/^([-\u2212]?) ?% ?/u, '$1').replace(/ ?%$/u, '')
  // Folded letter by letter: the text keeps its length.
  const small = foldKey(text)
  const names = unit === INCH ? INCH_SIGNS : [foldKey(unit)]
  const found = names.find((name) => small.endsWith(name))
  return found === undefined ? text : text.slice(0, -found.length).trimEnd()
}

/** "3/4", "1 1/2", "1-1/2". Not "11/2": that is one and a half to one reader and five and a half to another. */
const FRACTION = /^(?:(\d+)(?: |-| - ))?(\d+)\/(\d+)$/u

function fraction(text: string): ReadNumber | null {
  const spelled = text
    .replace(/ ?[½¼¾⅛⅜⅝⅞]/gu, (letter) => ` ${FRACTION_LETTERS[letter.trim()] ?? ''}`)
    .trim()
  const [, whole = '0', above, below] = FRACTION.exec(spelled) ?? []
  if (above === undefined || below === undefined) return null
  const [over, under] = [Number(above), Number(below)]
  return over > 0 && over < under ? { value: Number(whole) + over / under } : WRONG
}

/** In groups of three from the end, as a thousand is written. */
const grouped = (text: string, sign: string): boolean =>
  sign === '.' ? /^[1-9]\d{0,2}(?:\.\d{3})+$/u.test(text) : /^[1-9]\d{0,2}(?:,\d{3})+$/u.test(text)

/** The digits with a point before the decimals, or what is wrong. */
function plainDigits(text: string, locale: Locale): string | null {
  if (!/^\d*(?:[.,]\d+)*$/u.test(text) || text === '') return null
  const signs = [...text.matchAll(/[.,]/gu)].map(([sign]) => sign)
  const last = signs.at(-1)
  if (last === undefined) return text
  const at = text.lastIndexOf(last)
  if (new Set(signs).size === 2) {
    const other = last === '.' ? ',' : '.'
    const whole = text.slice(0, at)
    return signs.indexOf(last) === signs.length - 1 && grouped(whole, other)
      ? `${whole.replaceAll(other, '')}.${text.slice(at + 1)}`
      : null
  }
  if (signs.length > 1) return grouped(text, last) ? text.replaceAll(last, '') : null
  // One sign is the decimal one, in both languages: 7.11 and 7,11. Only 12.000 says nothing of it: the
  // table itself writes twelve thousand so.
  const thousands = locale === 'tr' ? '.' : ','
  if (last === thousands && /^[1-9]\d{0,2}[.,]000$/u.test(text)) return 'ambiguous_number'
  return text.replace(',', '.')
}

/** `text` is clean: one kind of space, none at the ends. */
export function readNumber(text: string, unit: string | undefined, locale: Locale): ReadNumber {
  const bare = withoutUnit(text, unit)
  const isNegative = /^[-\u2212]/u.test(bare)
  const digits = isNegative ? bare.slice(1).trimStart() : bare
  const parts = unit === INCH && !isNegative ? fraction(digits) : null
  if (parts !== null) return parts
  const plain = plainDigits(digits, locale)
  if (plain === null) return WRONG
  if (plain === 'ambiguous_number') return { code: 'ambiguous_number' }
  const [whole = '', decimals = ''] = plain.split('.')
  // Digits that would be lost without a word.
  if (decimals !== '' && (whole + decimals).replace(/^0+/u, '').length > DIGITS) {
    return { code: 'too_many_decimals' }
  }
  const value = Number(plain)
  return { value: isNegative ? -value : value }
}

/** "1-5", "1 ile 5", "1 to 5", and what the table writes: "1 ile 5 arası". */
const BETWEEN = / ?(?:\.\.|…| ile | to |[-\u2013\u2014]) ?/u

export type ReadRange =
  { readonly from: number; readonly to: number } | { readonly code: NumberCode }

export function readRange(text: string, unit: string | undefined, locale: Locale): ReadRange {
  const bare = text.replace(/ arası$/iu, '')
  // Not a minus before the first number.
  const at = BETWEEN.exec(bare.slice(1))
  if (at === null) return { code: 'wrong_type' }
  const first = readNumber(bare.slice(0, at.index + 1), unit, locale)
  const second = readNumber(bare.slice(at.index + 1 + at[0].length), unit, locale)
  if ('code' in first) return first
  return 'code' in second ? second : { from: first.value, to: second.value }
}
