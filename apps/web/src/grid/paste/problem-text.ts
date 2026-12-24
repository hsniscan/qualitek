import type { Locale } from '../../messages.ts'
import type { CellCode, CellRule } from '../write/cell-rule.ts'
import { refusalText } from '../write/refusal-text.ts'
import { PASTE_LIMITS, type Clipboard, type ClipboardCode } from './clipboard.ts'
import type { NotMapped } from './headings.ts'
import type { KeyState } from './mapping.ts'
import { sayIn, type PasteMessageKey } from './messages-paste.ts'
import type { PasteCode, RowCode } from './read-block.ts'

// From a code to a sentence (decision 0027). A code without one does not compile: each table names all of its codes.

const CLIPBOARD: Readonly<Record<ClipboardCode, PasteMessageKey>> = {
  empty: 'refused_empty',
  too_long: 'refused_too_long',
  too_many_rows: 'refused_too_many_rows',
  too_many_columns: 'refused_too_many_columns',
  uneven_rows: 'refused_uneven_rows',
  unclear_quotes: 'refused_unclear_quotes',
}

const MOST: Readonly<Partial<Record<ClipboardCode, number>>> = {
  too_many_rows: PASTE_LIMITS.rows,
  too_many_columns: PASTE_LIMITS.columns,
}

export const clipboardText = (
  { code, count = 0 }: Pick<Extract<Clipboard, { readonly kind: 'refused' }>, 'code' | 'count'>,
  locale: Locale,
): string => sayIn(locale)(CLIPBOARD[code], { count, most: MOST[code] ?? 0 })

const NOT_MAPPED: Readonly<Record<NotMapped, PasteMessageKey>> = {
  no_heading: 'why_no_heading',
  no_such_column: 'why_no_such_column',
  twice_in_sheet: 'why_twice_in_sheet',
  twice_in_table: 'why_twice_in_table',
  not_writable: 'why_not_writable',
  under_another: 'why_under_another',
}
export const notMappedText = (why: NotMapped, locale: Locale): string =>
  sayIn(locale)(NOT_MAPPED[why])

const NUMBER: Readonly<Record<Exclude<KeyState['kind'], 'ready'>, PasteMessageKey>> = {
  no_key: 'number_none',
  missing: 'number_missing',
  not_said: 'number_not_said',
}
export const numberText = (
  state: Exclude<KeyState, { readonly kind: 'ready' }>,
  names: string,
  locale: Locale,
): string => sayIn(locale)(NUMBER[state.kind], { names })

const ROWS: Readonly<Record<RowCode, PasteMessageKey>> = {
  key_part_not_said: 'row_key_part_not_said',
  key_part_left_out: 'row_key_part_left_out',
  nothing_above: 'row_nothing_above',
  key_part_missing: 'row_key_part_missing',
  key_part_problem: 'row_key_part_problem',
}
export const rowText = (code: RowCode, locale: Locale): string => sayIn(locale)(ROWS[code])

const PASTED: Readonly<Record<PasteCode, PasteMessageKey>> = {
  formula_error: 'cell_formula_error',
  too_narrow: 'cell_too_narrow',
  exponent: 'cell_exponent',
  ditto_sign: 'cell_ditto_sign',
  no_year: 'cell_no_year',
  ambiguous_date: 'cell_ambiguous_date',
  other_date_order: 'cell_other_date_order',
  serial_day: 'cell_serial_day',
  other_decimal_sign: 'cell_other_decimal_sign',
  ambiguous_percent: 'cell_ambiguous_percent',
  nothing_not_said: 'cell_nothing_not_said',
  several_lines: 'cell_several_lines',
}

/** Where the table's own sentence tells somebody who types what to press. */
const INSTEAD: Readonly<Partial<Record<CellCode, PasteMessageKey>>> = {
  required: 'cell_required',
  dash_is_not_empty: 'cell_dash_is_not_empty',
  unknown_option: 'cell_unknown_option',
  ambiguous_option: 'cell_ambiguous_option',
  invisible_character: 'cell_invisible_character',
}

const isPasted = (code: PasteCode | CellCode): code is PasteCode => Object.hasOwn(PASTED, code)

export function cellProblemText(
  code: PasteCode | CellCode,
  rule: CellRule,
  locale: Locale,
): string {
  const own = isPasted(code) ? PASTED[code] : INSTEAD[code]
  if (own !== undefined) return sayIn(locale)(own)
  const { text, example } = refusalText(code as CellCode, { locale, rule })
  return example === null ? text : `${text} ${example}`
}
