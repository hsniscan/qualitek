import { foldKey, LIMITS } from '@qualitek/engine/records'
import type { CellRule } from '../write/cell-rule.ts'
import { namedOptions } from '../write/match-options.ts'
import { DASHES, visible } from '../write/read-cell.ts'

// What a worksheet shows where it has no value to show (decision 0027, section 6). It is no value in a text column
// either, nor in one single cell that is pasted.

export type SheetFault = 'formula_error' | 'too_narrow' | 'exponent' | 'ditto_sign'

/** "#REF!", "#BAŞV!", "#AD?", "#SAYI/0!" in any language; those that end without a sign; and those of LibreOffice. */
const FORMULA_ERROR = /^(?:#[\p{L}\d_/]+[!?]|#(?:n\/a|yok|nv|getting_data)|(?:err|hata):\d{3})$/u
const TOO_NARROW = /^#+$/u
/** As a worksheet writes it, always with a sign: "5E10" may be a code. */
const EXPONENT = /^[-+\u2212]?\d(?:[.,]\d+)?e[-+]\d{2,3}$/u
/** Also as people type it: '', "" and -"-. */
const DITTO = /^(?:["\u201c-\u201e\u2033\u3003]|''|""|-"-)$/u

const NOTHING_WORDS: ReadonlySet<string> = new Set(['n/a', 'na', 'n.a.', 'n.a', 'nr'])

/** Longer than any of these can be; not worked on, whatever it is. */
const isLong = (text: string): boolean => text.length > LIMITS.text
/** What each of these has at least; most cells do not, and are not worked on. */
const MAY_BE_FAULT = /[#:'"\u201c-\u201e\u2033\u3003]|e[^\p{L}\s]/iu
const MAY_BE_NOTHING = /^\P{L}*$|n[^\p{L}]*[ar]/iu

/** `text` as it was copied; null: it may be a value. */
export function sheetFault(text: string): SheetFault | null {
  if (isLong(text) || !MAY_BE_FAULT.test(text)) return null
  const seen = foldKey(visible(text))
  if (FORMULA_ERROR.test(seen)) return 'formula_error'
  if (TOO_NARROW.test(seen)) return 'too_narrow'
  if (EXPONENT.test(seen)) return 'exponent'
  return DITTO.test(seen) ? 'ditto_sign' : null
}

/** "-", "N/A", "N.A.", "NA", "NR": what people write for nothing. Not where the list of the column has an option of that name. */
export function meansNothing(text: string, { options = [] }: CellRule): boolean {
  if (isLong(text) || /[1-9]/u.test(text) || !MAY_BE_NOTHING.test(text)) return false
  const seen = visible(text)
  if (!DASHES.test(seen) && !NOTHING_WORDS.has(foldKey(seen))) return false
  return namedOptions(options, seen).length === 0
}
