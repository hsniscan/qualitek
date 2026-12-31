/**
 * Whether a number that is not there is one that is, only written in another way, or looks like none of the numbers
 * around it (decision 0024 §10.4). Nothing else is ever said: a number that differs from another by one digit is the
 * next one far more often than a slip. The only place that decides it; the database only sorts out (sieveOf).
 */
import { foldKey } from './fold.ts'
import { cleanText, withoutJoiners } from './text.ts'

/** How many numbers on either side say how the numbers of a project look there. */
export const NEIGHBOURS = 100
/** How many records are named at most. */
export const DOUBTS = 3

/** A letter that stands for a digit: one follows, and no letter is before it. */
const ZERO_OR_ONE = /(?<!\p{L})[oi](?=\d)/gu
/** Runs of digits and whatever else is no separator. */
const PIECE = /\d+|[^\d\s.\-_]+/gu
const DIGIT = /^\d/u
const LEADING_ZEROS = /^0+(?=\d)/u

/** Folded: its runs of digits without the zeros before them, and the letters between them, in their order. */
const piecesOf = (text: string): readonly string[] => {
  const folded = foldKey(withoutJoiners(cleanText(text)))
  const read = folded.replace(ZERO_OR_ONE, (letter) => (letter === 'o' ? '0' : '1'))
  return (read.match(PIECE) ?? []).map((piece) => piece.replace(LEADING_ZEROS, ''))
}
const digitsIn = (pieces: readonly string[]): readonly string[] =>
  pieces.filter((piece) => DIGIT.test(piece))

/** Of two numbers that are one the same text. A blank stands in no piece, so it keeps the runs of digits apart. */
const wholeOf = (pieces: readonly string[]): string =>
  pieces.map((piece) => (DIGIT.test(piece) ? ` ${piece} ` : piece)).join('')

/** What two numbers have in common only when they are one, however each is written; '' of one without any letter. */
export const sameNumber = (text: string): string => wholeOf(piecesOf(text))

/** As it is written, capitals and signs too: 'ISO-01013' is 'ISO-99999'. */
const shapeOf = (text: string): string => text.replace(/\d/gu, '9')

/**
 * What a number has in common with every other that is the same or has the same digits: the digits from two to nine (a
 * nought may be left out, and both others may be letters), or, where it has no digit at all, its letters.
 */
export type Sieve = { readonly digits: string } | { readonly letters: string }
export function sieveOf(text: string): Sieve {
  const pieces = piecesOf(text)
  const digits = digitsIn(pieces)
  return digits.length === 0
    ? { letters: pieces.join('') }
    : { digits: digits.join('').replace(/[01]/gu, '') }
}

/** The numbers beside the place where the typed one would stand, the nearest first. */
export interface Neighbours {
  readonly before: readonly string[]
  readonly after: readonly string[]
}

export interface Doubts<T> {
  /** The same number, written in another way. */
  readonly same: readonly T[]
  /** It looks like none of its neighbours, and these have the same digits. */
  readonly meant: readonly T[]
  /** It looks like none of its neighbours: one of them, when no record can be offered. */
  readonly like: string | null
}
export const NO_DOUBT: Doubts<never> = Object.freeze({ same: [], meant: [], like: null })

/** `candidates`: at least every record that the sieve lets through. */
export function alike<T extends { readonly number: string }>(
  typed: string,
  candidates: readonly T[],
  { before, after }: Neighbours,
): Doubts<T> {
  const pieces = piecesOf(typed)
  if (pieces.length === 0) return NO_DOUBT
  const whole = wholeOf(pieces)
  const read = candidates.map((one) => ({ one, theirs: piecesOf(one.number) }))
  const same = read.filter(({ theirs }) => wholeOf(theirs) === whole)
  if (same.length > 0) return { ...NO_DOUBT, same: same.slice(0, DOUBTS).map(({ one }) => one) }
  const near = [...before, ...after]
  // as it would be kept in a number (checkText)
  const shape = shapeOf(cleanText(typed).replace(/ {2,}/gu, ' '))
  if (near.length === 0 || near.some((number) => shapeOf(number) === shape)) return NO_DOUBT
  const digits = digitsIn(pieces).join(' ')
  const meant = read.filter(({ theirs }) => digits !== '' && digitsIn(theirs).join(' ') === digits)
  if (meant.length > 0) return { ...NO_DOUBT, meant: meant.slice(0, DOUBTS).map(({ one }) => one) }
  return { ...NO_DOUBT, like: near[0] ?? null }
}
