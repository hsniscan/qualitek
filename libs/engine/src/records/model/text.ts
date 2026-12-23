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
const ENDS = /^[ \n]+|[ \n]+$/gu
const BLANK = /^[\s\u0085]*$/u
/**
 * What joins the parts of an emoji, keeps letters apart, or says how a sign is drawn. Notes are written on a phone, so a
 * free text keeps them; it is compared without them.
 */
const JOINERS = /\u200c|\u200d|\ufe0e|\ufe0f/gu
/** Control characters, those that only steer the text around them, and halves of a pair, which JSON can carry. */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}]/u
/** Also the joiners and letters that are drawn as nothing: with them two numbers that look the same would differ. */
const INVISIBLE_IN_CODE = /[\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800]/u

/** U+FEFF is no white space here: it is not seen, and a text of nothing else is not an empty one. */
export const isBlank = (text: string): boolean => BLANK.test(text) && !text.includes('\uFEFF')

/** The text in the one form it is compared, stored and searched in; what is not seen stays in it. */
export function cleanText(text: string): string {
  return text.normalize('NFC').replace(LINE_END, '\n').replace(SPACE, ' ').replace(ENDS, '')
}

/** Without what nobody sees in it, for looking a text up. The twin in SQL is `translate` before qualitek_fold. */
export const withoutJoiners = (text: string): string => text.replace(JOINERS, '')

function hasInvisible(text: string, { type, inKey, pattern }: TextRules): boolean {
  const lines = type === 'long_text' ? text.replaceAll('\n', '') : text
  // a number or a short code: it stands in a key, or its field says how it is written
  if (inKey || pattern !== null) return INVISIBLE_IN_CODE.test(lines)
  const seen = withoutJoiners(lines)
  return INVISIBLE.test(seen) || isBlank(seen)
}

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

export function checkText(raw: string, rules: TextRules): CheckedText {
  if (isLonger(raw, rules.max * LIMITS.untrimmed)) return { code: 'too_long' }
  const clean = cleanText(raw)
  const text = rules.inKey ? clean.replace(/ {2,}/gu, ' ') : clean
  if (hasInvisible(text, rules)) return { code: 'invisible_character' }
  if (isLonger(text, rules.max)) return { code: 'too_long' }
  return rules.pattern?.test(text) === false ? { code: 'pattern' } : { text }
}
