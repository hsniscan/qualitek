// Signs that are drawn as nothing and come along when something is pasted (decision 0024, section 2).

/** No part of a number, a day or a name. A line end is one: the lines of a cell are its list. */
const UNSEEN = /(?!\n)[\p{Default_Ignorable_Code_Point}\p{Cc}\u2800]/u
const ALL_UNSEEN = new RegExp(UNSEEN, 'gu')
/** Between two digits, one of these stood for something: 1 and 5 are not 15. */
const APART = new RegExp(`\\d(?:${UNSEEN.source})+\\d`, 'u')
/** The joiners and the letters of a flag stay: at the end of a text they belong to the emoji before them. */
const AT_ENDS = /[\s\p{Cc}\u00ad\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f]/u

export const withoutUnseen = (text: string): string => text.replace(ALL_UNSEEN, '')

export const partsDigits = (text: string): boolean => APART.test(text)

/** Whether one stands anywhere between the first digit and the last. */
export function isInsideNumber(text: string): boolean {
  const first = text.search(/\d/u)
  if (first < 0) return false
  let last = text.length - 1
  while (!/\d/u.test(text.charAt(last))) last -= 1
  return UNSEEN.test(text.slice(first, last))
}

/** A text without what nobody sees at its ends; inside it stays, and the check of the server refuses it. */
export function withoutUnseenEnds(text: string): string {
  let [from, to] = [0, text.length]
  while (from < to && AT_ENDS.test(text.charAt(from))) from += 1
  while (to > from && AT_ENDS.test(text.charAt(to - 1))) to -= 1
  return text.slice(from, to)
}
