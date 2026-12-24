import { checkValue, cleanText, foldKey, LIMITS } from '@qualitek/engine/records'
import type { Locale } from '../../messages.ts'
import { fieldOf, type CellCode, type CellRule } from './cell-rule.ts'
import { namedOptions, optionsBeginning } from './match-options.ts'
import { readDay, readSheetDay, type DateOrder } from './read-day.ts'
import { readNumber, readRange, type SheetNumbers } from './read-number.ts'
import { isInsideNumber, partsDigits, withoutUnseen, withoutUnseenEnds } from './unseen.ts'

// From what somebody typed or pasted to the value of the cell (decision 0024, section 2): the one place
// where text becomes a value. It looks at no clock and asks nobody; whether the value may be stored is
// said by the check of the server itself (checkValue), so that both always say the same.

/** As a request carries it. */
export type CellValue =
  string | number | boolean | readonly string[] | { readonly from: number; readonly to: number }

export type ReadCell =
  /** Null: the cell is emptied. */
  | {
      readonly kind: 'value'
      readonly value: CellValue | null
      /** A day after today, with the year it was read with: a column of what was done warns of it. */
      readonly isAhead?: true
    }
  /**
   * Nothing in the list is called so, but one option begins so. It is not what was written: only a person who sees it
   * may choose it, and what is pasted goes through `withoutGuess`.
   */
  | { readonly kind: 'guess'; readonly suggested: CellValue }
  /** A record, a party or a person: the server knows who is meant. */
  | { readonly kind: 'lookup'; readonly text: string }
  | { readonly kind: 'refused'; readonly code: CellCode }

/** What is known of the worksheet a column is copied from (decision 0027, section 6). */
export interface SheetAnswers extends SheetNumbers {
  /** Null: nobody said, and only a day that can be read in one way is. */
  readonly dateOrder: DateOrder | null
}

export interface ReadContext {
  readonly locale: Locale
  /** The day it is in the project, `YYYY-MM-DD`; not the one of this computer. */
  readonly today: string
  /** What the cell has: an option that is out of use stays where it already is. */
  readonly now?: CellValue
  /** Only for one of many cells that are pasted: nothing is then completed or taken for the likelier. */
  readonly sheet?: SheetAnswers
}

type Raw = { readonly raw: CellValue; readonly isGuess?: boolean } | { readonly code: CellCode }

const refused = (code: CellCode): ReadCell => ({ kind: 'refused', code })

/** What people put into an empty cell of a worksheet. */
export const DASHES = /^[-\u2010-\u2015\u2212]+$/u

const LOOKED_UP: ReadonlySet<string> = new Set(['link', 'party', 'user'])
/** Nothing is typed into these: a file is chosen, a moment needs a zone, the rest comes from other records. */
const NOT_YET: ReadonlySet<string> = new Set([
  ...['file', 'photo', 'drawing', 'location', 'table', 'datetime'],
])

const YES: ReadonlySet<string> = new Set(['evet', 'e', 'yes', 'y', 'true', 'doğru', '1'])
const NO: ReadonlySet<string> = new Set(
  ['hayır', 'h', 'no', 'n', 'false', 'yanlış', '0'].map(foldKey),
)

function readYesNo(text: string): Raw {
  const word = foldKey(text)
  if (YES.has(word)) return { raw: true }
  return NO.has(word) ? { raw: false } : { code: 'wrong_type' }
}

type ReadOption = { readonly id: string; readonly isGuess: boolean } | { readonly code: CellCode }

function readOption(text: string, { options = [] }: CellRule, now: readonly string[]): ReadOption {
  const named = namedOptions(options, text, now)
  const isGuess = named.length === 0
  const [first, ...others] = isGuess ? optionsBeginning(options, text) : named
  if (first === undefined) return { code: 'unknown_option' }
  return others.length > 0 ? { code: 'ambiguous_option' } : { id: first.id, isGuess }
}

/** The options the cell has. */
function chosenNow(now: CellValue | undefined): readonly string[] {
  if (typeof now === 'string') return [now]
  return Array.isArray(now) ? (now as readonly string[]) : []
}

function readChoice(text: string, rule: CellRule, before: CellValue | undefined): Raw {
  const now = chosenNow(before)
  if (rule.many !== true) {
    const one = readOption(text, rule, now)
    return 'code' in one ? one : { raw: one.id, isGuess: one.isGuess }
  }
  // An option may have a comma in its own name; one that only begins so is no reason to read two as one.
  const whole = namedOptions(rule.options ?? [], text, now)
  if (whole.length === 1) return { raw: whole.map(({ id }) => id) }
  // Several stand on lines of their own or between semicolons; commas count where there is neither.
  const read = text
    .split(/[;\n]/u.test(text) ? /[;\n]/u : ',')
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .map((part) => readOption(part, rule, now))
  const wrong = read.find((one) => 'code' in one)
  if (wrong !== undefined) return wrong
  const chosen = read.flatMap((one) => ('id' in one ? [one] : []))
  // Signs between nothing and nothing.
  if (chosen.length === 0) return { code: notEmptied(rule) }
  return { raw: chosen.map(({ id }) => id), isGuess: chosen.some(({ isGuess }) => isGuess) }
}

function readTyped(text: string, rule: CellRule, context: ReadContext): Raw {
  const { locale, today, now, sheet } = context
  switch (rule.type) {
    case 'number': {
      const read = readNumber(text, rule, locale, sheet)
      return 'code' in read ? read : { raw: read.value }
    }
    case 'range': {
      const read = readRange(text, rule, locale, sheet)
      return 'code' in read ? read : { raw: read }
    }
    case 'date': {
      if (sheet !== undefined) {
        const read = readSheetDay(text, today, sheet.dateOrder)
        return 'code' in read ? { code: 'invalid_date' } : { raw: read.day }
      }
      const day = readDay(text, today)
      return day === null ? { code: 'invalid_date' } : { raw: day }
    }
    case 'boolean':
      return readYesNo(text)
    case 'choice':
      return readChoice(text, rule, now)
    default:
      return { code: 'not_supported' }
  }
}

/** One line of what can be seen; line ends stay apart as the lists of a worksheet cell do. */
export const visible = (text: string): string =>
  cleanText(withoutUnseen(cleanText(text))).replace(/ {2,}/gu, ' ')

/** Left out, it would make one number of two. */
function hidesSomething(text: string, type: string): boolean {
  if (type === 'date') return partsDigits(cleanText(text))
  return (type === 'number' || type === 'range') && isInsideNumber(cleanText(text))
}

const emptied = ({ required }: CellRule): ReadCell =>
  required ? refused('required') : { kind: 'value', value: null }

/** A sign that means "nothing" to whoever typed it empties no cell without a word. */
const notEmptied = ({ required }: CellRule): CellCode =>
  required ? 'required' : 'dash_is_not_empty'

function readText(text: string, rule: CellRule): ReadCell {
  const field = fieldOf(rule)
  if (field === null) return refused('field_read_only')
  const checked = checkValue(field, withoutUnseenEnds(text), undefined)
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
  const isDash = DASHES.test(seen) && namedOptions(rule.options ?? [], seen).length === 0
  if (isDash) return refused(notEmptied(rule))
  if (field === null) return lookUp(seen)
  if (hidesSomething(text, type)) return refused('invisible_character')
  const read = readTyped(seen, rule, context)
  if ('code' in read) return refused(read.code)
  const checked = checkValue(field, read.raw, context.now)
  if ('code' in checked) return refused(checked.code)
  if (checked.value === null) return emptied(rule)
  const value = checked.value as CellValue
  if (read.isGuess === true) return { kind: 'guess', suggested: value }
  // Both are written YYYY-MM-DD.
  const isAhead = type === 'date' && typeof value === 'string' && value > context.today
  return isAhead ? { kind: 'value', value, isAhead } : { kind: 'value', value }
}

/** What is written where nobody looks at each cell, as when many are pasted: a guess is a cell with a problem. */
export const withoutGuess = (cell: ReadCell): Exclude<ReadCell, { readonly kind: 'guess' }> =>
  cell.kind === 'guess' ? { kind: 'refused', code: 'unknown_option' } : cell
