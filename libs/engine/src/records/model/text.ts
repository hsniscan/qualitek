/**
 * How a text is written (decision 0019 §2): Unicode NFC, one kind of space, one kind of line end, nothing at its ends.
 * What is cleaned once stays as it is when cleaned again.
 */
import type { FieldCode } from './errors.ts'
import { LIMITS } from './limits.ts'

/** Every white space that does not end a line. */
const SPACE = /[\t\p{Zs}]/gu
const LINE_END = /\r\n?|[\v\f\u0085\u2028\u2029]/gu
/** The ends of a text, line ends included: a cell of a worksheet is often pasted with one. */
const START = /^[ \n]+/u
/** Only from where the white space begins: from every character of a long run it would take the square of its length. */
const END = /(?<![ \n])[ \n]+$/u
/**
 * More marks on one letter than any language has (Unicode allows a text to be cut after 30). Putting them in order takes
 * the square of their number, so such a text is not normalized at all.
 */
const PILE = /\p{M}{31}/u
const BLANK = /^[\s\u0085]*$/u
/**
 * What joins the parts of an emoji, keeps letters apart, or says how a sign is drawn. Notes are written on a phone, so a
 * free text keeps them; it is compared without them.
 */
export const JOINERS = '\u200c\u200d\ufe0e\ufe0f'
const JOINER = new RegExp(Array.from(JOINERS).join('|'), 'gu')
/** The flag of a part of a country: a black flag, the letters of the part, which nobody sees, and their end. */
const PART_FLAG = /\u{1f3f4}[\u{e0030}-\u{e0039}\u{e0061}-\u{e007a}]{3,6}\u{e007f}/gu
/** Control characters, those that only steer the text around them, and halves of a pair, which JSON can carry. */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}]/u
/** Drawn as nothing, whatever they are for. */
const UNSEEN = /[\p{Default_Ignorable_Code_Point}\u2800]/gu
/** Also the joiners and letters that are drawn as nothing: with them two numbers that look the same would differ. */
const INVISIBLE_IN_CODE = /[\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800]/u

/** U+FEFF is no white space here: it is not seen, and a text of nothing else is not an empty one. */
export const isBlank = (text: string): boolean => BLANK.test(text) && !text.includes('\uFEFF')

/** The text in the one form it is compared, stored and searched in; what is not seen stays in it. */
export function cleanText(text: string): string {
  const spaced = text.normalize('NFC').replace(LINE_END, '\n').replace(SPACE, ' ')
  return spaced.replace(START, '').replace(END, '')
}

/** Without what nobody sees in it, for looking a text up. The twin in SQL is `translate` before qualitek_fold. */
export const withoutJoiners = (text: string): string => text.replace(JOINER, '')

function hasInvisible(text: string, { type, inKey, pattern }: TextRules): boolean {
  const lines = type === 'long_text' ? text.replaceAll('\n', '') : text
  // a number or a short code: it stands in a key, or its field says how it is written
  if (inKey || pattern !== null) return INVISIBLE_IN_CODE.test(lines)
  if (INVISIBLE.test(withoutJoiners(lines).replace(PART_FLAG, 'x'))) return true
  // a text nobody sees anything of would pass for a value and look like none
  return isBlank(lines.replace(UNSEEN, ''))
}

/** Whether the database can hold the text: the character U+0000 it refuses, half of a pair is no character to it. */
export const isStorable = (text: string): boolean => !text.includes('\0') && text.isWellFormed()

/** In characters as the database counts them; a pair is one. */
export const isLonger = (text: string, max: number): boolean =>
  text.length > max && (text.length > 2 * max || Array.from(text).length > max)

export interface TextRules {
  readonly type: 'text' | 'long_text'
  readonly max: number
  readonly inKey: boolean
  readonly pattern: RegExp | null
}

export type CheckedText = { readonly text: string } | { readonly code: FieldCode }

/** Longer than any text with the white space around it: asked before anything is done with the text. */
export const isTooLong = (raw: string, max: number): boolean => raw.length > max * LIMITS.untrimmed

export function checkText(raw: string, rules: TextRules): CheckedText {
  if (isTooLong(raw, rules.max)) return { code: 'too_long' }
  if (PILE.test(raw)) return { code: 'invisible_character' }
  const clean = cleanText(raw)
  const text = rules.inKey ? clean.replace(/ {2,}/gu, ' ') : clean
  if (hasInvisible(text, rules)) return { code: 'invisible_character' }
  if (isLonger(text, rules.max)) return { code: 'too_long' }
  return rules.pattern?.test(text) === false ? { code: 'pattern' } : { text }
}
