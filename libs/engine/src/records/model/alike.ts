/**
 * Numbers that may mean the same record (decision 0027 §3). Whoever copies a number out of a worksheet often writes it
 * a little otherwise, or leaves an optional part of it out: such a record is never taken for the one that was asked
 * for, and never overlooked either. All texts here are parts of keys, folded (fold.ts) and still escaped.
 */
import type { KeyPart } from './types.ts'

/** Why two numbers may be one: written otherwise, or one of them without an optional part the other has. */
export type Alike = 'spelling' | 'empty'

const BLANKS = /[ -]/gu
const ZEROS = /(^|[^0-9])0+(?=[0-9])/gu
const DIGITS = /^[0-9]+$/u
const FIRST_LETTERS = /^[^0-9]+/u

/**
 * A part without its blanks, its hyphens and the zeros a number begins with. In both orders, because each shows
 * something the other hides: "1-01" is 1-1 to one reader and 101 to another.
 */
const spellings = (part: string): readonly string[] => [
  ...new Set([
    part.replace(ZEROS, '$1').replace(BLANKS, ''),
    part.replace(BLANKS, '').replace(ZEROS, '$1'),
  ]),
]

const areAlike = (a: string, b: string): boolean =>
  a !== '' &&
  (a === b ||
    // somebody wrote the number alone: "01" for W01
    (DIGITS.test(a) && a === b.replace(FIRST_LETTERS, '')) ||
    (DIGITS.test(b) && b === a.replace(FIRST_LETTERS, '')))

/** A company is named by its key, which is nobody's spelling. */
const isParty = (part: string): boolean => part.startsWith('@')

/** Whether two parts are one part, spelled in two ways. */
export const isSpelledLike = (a: string, b: string): boolean =>
  a === b ||
  (!isParty(a) &&
    !isParty(b) &&
    spellings(a).some((one) => spellings(b).some((other) => areAlike(one, other))))

/** A key field of the number that is asked for. */
export interface AskedPart {
  readonly part: KeyPart
  readonly required: boolean
  /** What the field gives to the key; null: nothing was written. */
  readonly texts: readonly string[] | null
  /** Dates, amounts and options are never spelled in two ways. */
  readonly isText: boolean
}

type Same = (a: string, b: string) => boolean
const isExact: Same = (a, b) => a === b

const emptiesOf = ({ as, empties }: KeyPart): number => (as === 'link' ? empties : 1)

/** `parts`: those of a stored key. Null: the two are not alike. What differs only in its spelling is 'spelling'. */
export function alikeBy(
  asked: readonly AskedPart[],
  parts: readonly string[],
  isLike: Same = isSpelledLike,
): Alike | null {
  const [first, ...rest] = asked
  if (first === undefined) return parts.length === 0 ? 'spelling' : null
  const { part, required, texts, isText } = first
  const after = (count: number): Alike | null => alikeBy(rest, parts.slice(count), isLike)
  const empties = emptiesOf(part)
  const isEmpty = parts.length >= empties && parts.slice(0, empties).every((text) => text === '')
  if (texts === null) {
    if (isEmpty) {
      const same = after(empties)
      if (same !== null) return same
    }
    // whatever stands there: how many parts it has is not known
    return parts.some((_text, n) => after(n + 1) !== null) ? 'empty' : null
  }
  const same = isText ? isLike : isExact
  const isSame =
    texts.length <= parts.length && texts.every((text, n) => same(text, parts[n] ?? ''))
  const alike = isSame ? after(texts.length) : null
  if (alike !== null) return alike
  return !required && isEmpty && after(empties) !== null ? 'empty' : null
}

/** What is left of a part when all that `isSpelledLike` overlooks is gone, but for the letters before a number. */
export const BARE = ' -0\\'
const bare = (text: string): string => text.replace(/[ \-0\\]/gu, '')

/**
 * By what the few that may be alike are found among all: the ends of the key, which stand where they are whatever is
 * left out between them. An end that may be left out itself says nothing.
 */
export interface Ends {
  readonly first: boolean
  readonly last: boolean
}
export const endsOf = (asked: readonly Pick<AskedPart, 'required'>[]): Ends => ({
  first: asked[0]?.required === true,
  last: asked.at(-1)?.required === true,
})

/** Of each end whether only its digits are compared: somebody wrote nothing else. */
export type EndsAs = Ends
export interface AskedEnds {
  readonly as: EndsAs
  /** Those an alike key may have; it has one of them, and others may have them too. */
  readonly names: readonly string[]
}

const isDigits = (text: string): boolean => DIGITS.test(text.replace(/[ \-\\]/gu, ''))
const digitsOf = (text: string): string => text.replace(FIRST_LETTERS, '')
/** Cut where a bar stands, inside a part as well: the database cuts the same. */
const endsIn = (key: string): readonly [string, string] => {
  const cut = key.split('|')
  return [cut[0] ?? '', cut.at(-1) ?? '']
}

/** The ends of a stored key in one of these forms; the twin of `endsInSql` (match-sql.ts). */
export function endsAs(key: string, ends: Ends, as: EndsAs): string {
  const [first, last] = endsIn(key).map(bare) as [string, string]
  return [
    ...(ends.first ? [as.first ? digitsOf(first) : first] : []),
    ...(ends.last ? [as.last ? digitsOf(last) : last] : []),
  ].join('|')
}

/** `key`: the number that is asked for, as it would be stored. */
export function askedEnds(key: string, ends: Ends): AskedEnds {
  const [first, last] = endsIn(key)
  const names = (text: string): readonly string[] => {
    const [whole, digits] = [bare(text), digitsOf(bare(text))]
    // the other one may have been written without its letters; what has no digits is never alike to digits alone
    return isDigits(text) || !/[0-9]/u.test(text) ? [whole] : [...new Set([whole, digits])]
  }
  const firsts = ends.first ? names(first) : null
  const lasts = ends.last ? names(last) : null
  return {
    as: { first: ends.first && isDigits(first), last: ends.last && isDigits(last) },
    names:
      firsts === null
        ? (lasts ?? [])
        : firsts.flatMap((one) => lasts?.map((other) => `${one}|${other}`) ?? [one]),
  }
}
