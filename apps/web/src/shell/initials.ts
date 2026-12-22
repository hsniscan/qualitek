import type { Locale } from '../messages.ts'

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u

/**
 * The first letter as a reader sees it: marks stay with it, a bracket or quote before it does not
 * count. A word without any letter gives its first sign.
 */
const firstLetter = (word: string, locale: Locale): string => {
  const signs = [...new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(word)]
  const found = signs.find(({ segment }) => LETTER_OR_DIGIT.test(segment)) ?? signs[0]
  return found?.segment ?? ''
}

/**
 * One or two capital letters for the person's circle: the first and the last word of the name.
 * The language matters: a Turkish "i" becomes "İ", not "I".
 */
export function initials(name: string, locale: Locale): string {
  const words = name.split(/\s+/u).filter((word) => word !== '')
  const picked = words.length > 1 ? [words[0], words.at(-1)] : words
  return picked
    .map((word) => firstLetter(word ?? '', locale))
    .join('')
    .toLocaleUpperCase(locale)
}
