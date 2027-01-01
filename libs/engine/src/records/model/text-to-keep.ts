/** How a text that does not fit its field is kept (decision 0034 §4a). Apart, for the browser asks it as well. Pure. */
import { LIMITS } from './limits.ts'
import { cleanText, isLonger, isTooLong } from './text.ts'

/** What is not seen of a text; the ends of its lines are spaces before. */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}]/gu

/** What the file says, as it is kept; null: nothing is left of it, or it is too long to stand in a cell. */
export function textToKeep(raw: string): string | null {
  if (isTooLong(raw, LIMITS.unfit)) return null
  const text = cleanText(cleanText(raw).replaceAll('\n', ' ').replace(INVISIBLE, ''))
  return text === '' || isLonger(text, LIMITS.unfit) ? null : text
}
