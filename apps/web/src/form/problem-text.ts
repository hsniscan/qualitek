import type { RefusalCode } from '../grid/write/refusal-text.ts'
import { refusalText } from '../grid/write/refusal-text.ts'
import type { Locale } from '../messages.ts'
import { unitText } from './controls.tsx'
import { formText, type FormMessageKey } from './messages-form.ts'
import type { ValueRule } from './types.ts'

// What is wrong with a value of the window, said to whoever typed it. The sentences are those of the table
// (grid/write/refusal-text.ts) where they fit a window; where they speak of a cell or a column, it has its own.

/** Said as the table says it. */
const AS_IN_THE_TABLE: ReadonlySet<string> = new Set<RefusalCode>([
  ...(['too_long', 'invisible_character', 'key_empty', 'key_too_long'] as const),
  ...(['inactive_option', 'unknown_option', 'duplicate'] as const),
  ...(['ambiguous_number', 'improper_fraction', 'fraction_does_not_fit'] as const),
  'too_many_decimals',
])
/** The same, but only of a number: of anything else they would say something that is not so. */
const OF_A_NUMBER: ReadonlySet<string> = new Set<RefusalCode>([
  'wrong_type',
  'too_small',
  'too_large',
])

function ownKey(code: string, { unit }: ValueRule): FormMessageKey {
  switch (code) {
    case 'required':
    case 'dash_is_not_empty':
    case 'pattern':
    case 'link_not_found':
    case 'several_found':
    case 'lookup_unread':
    case 'not_chosen':
    case 'text_left':
    case 'place_renamed':
      return code
    case 'other_unit':
      return unit === undefined ? 'no_unit' : 'other_unit'
    default:
      return 'not_accepted'
  }
}

/** The value itself is not repeated. */
export function problemText(code: string, rule: ValueRule, locale: Locale): string {
  if (AS_IN_THE_TABLE.has(code) || (rule.type === 'number' && OF_A_NUMBER.has(code))) {
    const { text, example } = refusalText(code as RefusalCode, { locale, rule })
    return example === null ? text : `${text} ${example}`
  }
  if ((rule.type === 'date' || rule.type === 'range') && code !== 'required')
    return refusalText(code as RefusalCode, { locale, rule }).text
  const unit = rule.unit === undefined ? '' : unitText(rule.unit, locale)
  return formText(locale, ownKey(code, rule), { unit })
}
