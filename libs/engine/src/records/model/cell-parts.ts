/**
 * A cell of a file that names several records or options (decision 0034 §4a). The order matters: what is shown of a
 * record may have a stroke of its own ("T-1 / us"), so a part is taken apart at one only when nothing is called by the
 * whole of it. Apart from the others, for the browser asks it as well. Pure.
 */
import { cleanText } from './text.ts'

const LISTED = /[;,\n]/u
const JOINED = /[/+&\n]/u
/** What is not seen of a number; the ends of lines are told apart before. */
const UNSEEN = /(?!\n)[\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800]/gu

const split = (text: string, at: RegExp): readonly string[] =>
  cleanText(text)
    .replace(UNSEEN, '')
    .split(at)
    .map((part) => cleanText(part).replace(/ {2,}/gu, ' '))
    .filter((part) => part !== '')

/** Between the signs of a list: `;`, `,` and the end of a line. */
export const listedParts = (text: string): readonly string[] => split(text, LISTED)
/** Also between `/`, `+` and `&`, which may stand in one number: only of a part that is not known as a whole. */
export const joinedParts = (text: string): readonly string[] => split(text, JOINED)
/** At every sign. */
export const partsOf = (text: string): readonly string[] => listedParts(text).flatMap(joinedParts)

/** `T-1 / us` is one number and the company it is of: one part has digits, the others say something of it. */
function joinsSeveral(part: string): boolean {
  const parts = joinedParts(part)
  return parts.length > 1 && parts.filter((one) => /\d/u.test(one)).length !== 1
}

/** Whether a text names more than one: then a link to one of them is not all it says. */
export function namesSeveral(text: string): boolean {
  const parts = listedParts(text)
  return parts.length > 1 || parts.some(joinsSeveral)
}

/**
 * Whether a text may say more than one number, also by signs at which no cell is taken apart ("T-1 T-2", "T-1 | T-2"):
 * before a link takes its place it is asked whether the text is the number of what is linked (text-left.ts). Wider than
 * `namesSeveral`: one question too many is better than a number that is gone unasked.
 */
export const maySayMore = (text: string): boolean =>
  text.split(/[\s;,/+&|()]+/u).filter((part) => /[\p{L}\p{N}]/u.test(part)).length > 1
