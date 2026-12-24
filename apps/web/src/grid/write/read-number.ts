import { foldKey } from '@qualitek/engine/records'
import type { Locale } from '../../messages.ts'
import type { CellRule } from './cell-rule.ts'

// Numbers as people type them, and as another program puts them on the clipboard (decision 0024,
// section 2). Nothing is guessed or rounded: a text that could be two numbers is refused.

export type NumberCode =
  | 'ambiguous_number'
  | 'wrong_type'
  | 'too_many_decimals'
  | 'other_unit'
  | 'improper_fraction'
  | 'fraction_does_not_fit'
export type ReadNumber = { readonly value: number } | { readonly code: NumberCode }
export type NumberRule = Pick<CellRule, 'unit' | 'decimals'>

export type DecimalSign = '.' | ','
/** How the worksheet a number is copied from writes it (decision 0027, section 6); never given for what is typed. */
export interface SheetNumbers {
  /** Null: nobody said, and "1.250" is not read, whatever the language and the decimals of the column. */
  readonly decimalSign: DecimalSign | null
  /** Of a percentage: a number up to one is a part of one, 0,25 is 25 and 1 is 100. */
  readonly isShare: boolean
}

/** The digits, with a point before the decimals. */
type Digits = { readonly digits: string } | { readonly code: NumberCode }

const WRONG = { code: 'wrong_type' } as const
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

/** Milli or mega: a thousand million times apart. Not of a metre, a millimetre or a minute, often typed in capitals. */
const MILLI_OR_MEGA = /^m(?!m|in$|[²³23]?$)/iu

/** Whether `end`, as it was typed, is the unit: in any case, where the case does not make another unit of it. */
const isUnit = (end: string, unit: string): boolean =>
  foldKey(end) === foldKey(unit) && (!MILLI_OR_MEGA.test(unit) || end.startsWith(unit.charAt(0)))

/** The text without the unit of the column, which may stand after the number and need not. */
function withoutUnit(text: string, unit: string | undefined): string {
  if (unit === undefined) return text
  if (unit === PERCENT) return text.replace(/^([-\u2212]?) ?% ?/u, '$1').replace(/ ?%$/u, '')
  // Folding goes letter by letter: a text keeps its length.
  const names = unit === INCH ? INCH_SIGNS : [unit]
  const found = names.find((name) => isUnit(text.slice(-name.length), name))
  return found === undefined ? text : text.slice(0, -found.length).trimEnd()
}

/** "34 cm", "DN50": a number, and letters or a sign that are not the unit of the column. */
const WITH_OTHER_UNIT =
  /^(?:[\d.,/ ]*\d ?[\p{L}%°"'\u2019\u201d\u2032\u2033][\p{L}/²³"'\u2019\u2032]*|[\p{L}%]+ ?\d[\d.,]*)$/u

/** "3/4", "1 1/2", "1-1/2". */
const FRACTION = /^(?:(\d+)(?: |-| - ))?(\d{1,4})\/(\d{1,4})$/u

/** The digits after the point of a part of one; null when they do not end, or not where a number keeps them. */
function decimalsOf(over: number, under: number): string | null {
  let digits = ''
  for (let rest = over; rest > 0; rest = (rest * 10) % under) {
    if (digits.length === DIGITS) return null
    digits += String(Math.floor((rest * 10) / under))
  }
  return digits
}

/** Null: the text is no fraction. */
function fraction(text: string, decimals: number | undefined): Digits | null {
  const spelled = text
    .replace(/ ?[½¼¾⅛⅜⅝⅞]/gu, (letter) => ` ${FRACTION_LETTERS[letter.trim()] ?? ''}`)
    .trim()
  const [, whole = '0', above, below] = FRACTION.exec(spelled) ?? []
  if (above === undefined || below === undefined) return null
  const [over, under] = [Number(above), Number(below)]
  if (over === 0 || under === 0) return WRONG
  // "11/2" is one and a half to one reader and five and a half to another.
  if (over >= under) return { code: 'improper_fraction' }
  const part = decimalsOf(over, under)
  return part === null || part.length > (decimals ?? DIGITS)
    ? { code: 'fraction_does_not_fit' }
    : { digits: `${whole}.${part}` }
}

/** In groups of three from the end, as a thousand is written. */
const grouped = (text: string, sign: string): boolean =>
  sign === '.' ? /^[1-9]\d{0,2}(?:\.\d{3})+$/u.test(text) : /^[1-9]\d{0,2}(?:,\d{3})+$/u.test(text)

/**
 * Whether a number with one sign and three digits after it ("1.250") may as well be a thousand. In a column that keeps
 * three decimals it may not, but for "12.000": the table itself writes twelve thousand so. Where the column says
 * nothing of decimals, the decimal sign of the language is what it is; else 1,375 could not be typed at all.
 */
function mayBeThousands(
  text: string,
  sign: string,
  decimals: number | undefined,
  locale: Locale,
): boolean {
  if (!grouped(text, sign)) return false
  if (decimals !== undefined && decimals < 3) return true
  const isThousandsSign = sign === (locale === 'tr' ? '.' : ',')
  return isThousandsSign && (decimals === undefined || text.endsWith('000'))
}

/** One sign and what is on both sides of it, where the worksheet is known to write its decimals so. */
function sheetDigits(text: string, sign: string, decimalSign: DecimalSign | null): Digits {
  const isGrouped = grouped(text, sign)
  if (decimalSign === null ? !isGrouped : sign === decimalSign) {
    return { digits: text.replace(',', '.') }
  }
  return decimalSign !== null && isGrouped
    ? { digits: text.replace(sign, '') }
    : { code: 'ambiguous_number' }
}

function plainDigits(
  text: string,
  decimals: number | undefined,
  locale: Locale,
  sheet: SheetNumbers | undefined,
): Digits {
  if (!/^\d*(?:[.,]\d+)*$/u.test(text) || text === '') return WRONG
  const signs = [...text.matchAll(/[.,]/gu)].map(([sign]) => sign)
  const last = signs.at(-1)
  if (last === undefined) return { digits: text }
  const at = text.lastIndexOf(last)
  const isMixed = new Set(signs).size === 2
  const said = sheet?.decimalSign ?? null
  // The sign of the thousands stands where the worksheet writes its decimals, or the other way round.
  if (said !== null && signs.length > 1 && (last === said) !== isMixed) {
    return { code: 'ambiguous_number' }
  }
  if (isMixed) {
    const other = last === '.' ? ',' : '.'
    const whole = text.slice(0, at)
    return signs.indexOf(last) === signs.length - 1 && grouped(whole, other)
      ? { digits: `${whole.replaceAll(other, '')}.${text.slice(at + 1)}` }
      : WRONG
  }
  if (signs.length > 1) return grouped(text, last) ? { digits: text.replaceAll(last, '') } : WRONG
  if (sheet !== undefined) return sheetDigits(text, last, said)
  // One sign is the decimal one, in both languages: 7.11 and 7,11.
  return mayBeThousands(text, last, decimals, locale)
    ? { code: 'ambiguous_number' }
    : { digits: text.replace(',', '.') }
}

/** A hundred times a number up to one, by its digits: 0.07 * 100 is not 7. */
function hundredTimes(digits: string): string {
  if (Number(digits) > 1) return digits
  const [whole = '', part = ''] = digits.split('.')
  return `${whole}${part.padEnd(2, '0').slice(0, 2)}.${part.slice(2)}`
}

/** `text` is clean: one kind of space, none at the ends. */
export function readNumber(
  text: string,
  { unit, decimals }: NumberRule,
  locale: Locale,
  sheet?: SheetNumbers,
): ReadNumber {
  const bare = withoutUnit(text, unit)
  const isNegative = /^[-\u2212]/u.test(bare)
  const unsigned = isNegative ? bare.slice(1).trimStart() : bare
  if (WITH_OTHER_UNIT.test(unsigned)) return { code: 'other_unit' }
  const parts = unit === INCH && !isNegative ? fraction(unsigned, decimals) : null
  const read = parts ?? plainDigits(unsigned, decimals, locale, sheet)
  if ('code' in read) return read
  // "%0,5" says itself what it is.
  const isShare = sheet?.isShare === true && unit === PERCENT && bare === text
  const digits = isShare ? hundredTimes(read.digits) : read.digits
  const [whole = '', part = ''] = digits.split('.')
  // Digits that would be lost without a word.
  if (part !== '' && (whole + part).replace(/^0+/u, '').length > DIGITS) {
    return { code: 'too_many_decimals' }
  }
  const value = Number(digits)
  return { value: isNegative ? -value : value }
}

/** "1-5", "1 ile 5", "1 to 5", and what the table writes: "1 ile 5 arası". Of a folded text: every dash is one. */
const BETWEEN = / ?(?:\.\.|…| ile | to |-) ?/u
const AFTER_RANGE = / arasi$/u

export type ReadRange =
  { readonly from: number; readonly to: number } | { readonly code: NumberCode }

export function readRange(
  text: string,
  rule: NumberRule,
  locale: Locale,
  sheet?: SheetNumbers,
): ReadRange {
  // Folded letter by letter: a place in it is the same place in the text.
  const small = foldKey(text).replace(AFTER_RANGE, '')
  // Not a minus before the first number.
  const at = BETWEEN.exec(small.slice(1))
  if (at === null) return WRONG
  const first = readNumber(text.slice(0, at.index + 1), rule, locale, sheet)
  const second = readNumber(
    text.slice(at.index + 1 + at[0].length, small.length),
    rule,
    locale,
    sheet,
  )
  if ('code' in first) return first
  return 'code' in second ? second : { from: first.value, to: second.value }
}
