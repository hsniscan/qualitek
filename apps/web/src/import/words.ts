import { IMPORT_LIMITS } from '@qualitek/engine/records'
import { errorText } from '../auth/FormAlert.tsx'
import type { ErrorCode } from '../api/contract.ts'
import { IMPORT_ROW_CODES } from '../api/imports-schema.ts'
import { cellText, cellView, dayText, type CellContext } from '../grid/cell-value.ts'
import type { PasteCode } from '../grid/paste/read-block.ts'
import { cellProblemText } from '../grid/paste/problem-text.ts'
import { isRefusalCode, refusalText } from '../grid/write/refusal-text.ts'
import type { CellRule } from '../grid/write/cell-rule.ts'
import { labelText } from '../ui/show.ts'
import { errorKey, type Locale, type MessageKey } from '../messages.ts'
import type { ChangedCell, OwnRefusal } from './groups.ts'
import type { RefusalCode } from './read/contract.ts'
import type { ImportState, Reason } from './session.ts'
import type { LeftCode, Refused } from './sheet-work.ts'
import type { ImportTarget } from './targets.ts'
import type { ImportTable } from './entry.ts'

// What the window of an upload says of each code (decision 0034 §8 of its contract). A new code does not compile before
// it has its sentence here.

type Words = Pick<CellContext, 't' | 'locale'>
export const countText = (n: number, locale: Locale): string => n.toLocaleString(locale)

/** A day of the file as the program writes days; anything else as it is. */
export const fileText = (text: string, locale: Locale): string =>
  text.replace(/^\d{4}-\d\d-\d\d(?=$| \d\d:)/u, (day) => dayText(day, locale))

const REASONS: Readonly<
  Record<RefusalCode | 'other_file' | 'other_table' | 'undo_refused', MessageKey> &
    Partial<Record<ErrorCode, MessageKey>>
> = {
  not_xlsx: 'import_why_not_xlsx',
  legacy_xls: 'import_why_not_xlsx',
  binary_xlsb: 'import_why_not_xlsx',
  encrypted: 'import_why_password',
  damaged: 'import_why_damaged',
  unsafe_xml: 'import_why_damaged',
  unsupported_zip: 'import_why_damaged',
  unsupported_encoding: 'import_why_damaged',
  file_too_large: 'import_why_too_large',
  too_large_inside: 'import_why_too_large',
  too_many_texts: 'import_why_too_large',
  too_many_rows: 'import_why_too_many_rows',
  too_many_columns: 'import_why_too_many_columns',
  file_unavailable: 'import_why_unavailable',
  reader_failed: 'import_why_reader_failed',
  other_file: 'import_why_other_file',
  other_table: 'import_why_other_table',
  undo_refused: 'import_why_undo_refused',
  id_taken: 'import_why_id_taken',
  chunk_taken: 'import_why_compared_again',
  chunk_out_of_order: 'import_why_compared_again',
  definition_changed: 'import_why_definition_changed',
  forbidden: 'import_why_forbidden',
  not_found: 'import_why_not_found',
  invalid_request: 'import_why_invalid_request',
}

/** Null: there is nothing to say but the phase itself. */
export function reasonText(reason: Reason | null, { t, locale }: Words): string | null {
  if (reason === null || reason === 'paused') return null
  const own = (REASONS as Readonly<Partial<Record<Reason, MessageKey>>>)[reason]
  if (own !== undefined) return t(own, { most: countText(IMPORT_LIMITS.fileRows, locale) })
  const code = reason as ErrorCode
  return errorText(t, { code, retryAfterSeconds: null }, { [code]: errorKey(code) })
}

const CELLS: Readonly<Record<PasteCode | Exclude<LeftCode, CellRuleCode>, MessageKey>> = {
  no_value: 'import_cell_no_value',
  no_room: 'import_cell_no_room',
  formula_error: 'import_cell_formula_error',
  unclear_format: 'import_cell_unclear_format',
  undefined: 'import_cell_undefined',
  many: 'import_cell_many',
  kept: 'import_cell_kept',
  locked: 'import_cell_locked',
  unfit: 'import_cell_unfit',
  hour_dropped: 'import_cell_hour_dropped',
  stands: 'import_cell_stands',
  taken_out: 'import_cell_taken_out',
  number_kept: 'import_cell_number_kept',
  not_loaded: 'import_cell_not_loaded',
  cut: 'import_cell_cut',
  not_cleared_number: 'import_not_cleared_number',
  not_cleared_required: 'import_not_cleared_required',
  not_cleared_party: 'import_not_cleared_party',
  not_cleared_loaded: 'import_not_cleared_loaded',
  not_cleared_hidden: 'import_not_cleared_hidden',
  not_cleared_no_right: 'import_not_cleared_no_right',
  asks_later: 'import_cell_asks_later',
  too_narrow: 'import_cell_too_narrow',
  exponent: 'import_cell_exponent',
  ditto_sign: 'import_cell_ditto_sign',
  no_year: 'import_cell_no_year',
  ambiguous_date: 'import_cell_ambiguous_date',
  other_date_order: 'import_cell_other_date_order',
  serial_day: 'import_cell_serial_day',
  other_decimal_sign: 'import_cell_other_decimal_sign',
  ambiguous_percent: 'import_cell_ambiguous_percent',
  nothing_not_said: 'import_cell_nothing_not_said',
  several_lines: 'import_cell_several_lines',
}
type CellRuleCode = Parameters<typeof cellProblemText>[0]

export function leftText(code: LeftCode, rule: CellRule | undefined, { t, locale }: Words): string {
  const own = (CELLS as Readonly<Partial<Record<LeftCode, MessageKey>>>)[code]
  if (own !== undefined) return t(own)
  if (code === 'field_read_only') return t('import_cell_read_only')
  return rule === undefined
    ? t('import_cell_unfit')
    : cellProblemText(code as CellRuleCode, rule, locale)
}

const ROW_CODES: ReadonlySet<string> = new Set(IMPORT_ROW_CODES)
const rowText = (code: Refused['code'], t: Words['t']): string =>
  t(`import_row_${code satisfies (typeof IMPORT_ROW_CODES)[number] | OwnRefusal['code'] | 'moved'}`)

/** Why nothing of a row is written: each cell that is wrong, by its name, with what is wrong with it. */
export function refusedText(
  { code, fields }: Refused,
  targets: readonly ImportTarget[],
  { t, locale }: Words,
): string {
  const whole = rowText(code, t)
  const named = fields.map((field) => {
    // The server names the field; which of its places it was is not said.
    const own = targets.filter(({ path }) => path === field.path)
    const [target, ...more] =
      own.length > 0 ? own : targets.filter(({ spot }) => spot?.field === field.path)
    const name = target === undefined || more.length > 0 ? '' : labelText(target.name, locale, '')
    const wrong = field.code
    if (wrong === null || wrong === code) return { name, why: whole }
    if (wrong === 'link_not_found') return { name, why: t('import_field_link_not_found') }
    if (ROW_CODES.has(wrong)) return { name, why: rowText(wrong as Refused['code'], t) }
    if (target === undefined || !isRefusalCode(wrong)) return { name, why: whole }
    const { text, example } = refusalText(wrong, { locale, rule: target.rule, target: '' })
    return { name, why: example === null ? text : `${text} ${example}` }
  })
  if (named.length === 0) return whole
  return [...Map.groupBy(named, ({ why }) => why)]
    .map(([why, all]) => {
      const names = [...new Set(all.map(({ name }) => name))].filter((name) => name !== '')
      return names.length === 0 ? why : t('import_row_why', { why, names: names.join('; ') })
    })
    .join(' ')
}

const isText = (value: unknown): value is string => typeof value === 'string'
/** The ids of a cell of links: the server says no names (`Side`). */
export const idsIn = (side: ChangedCell['now']): readonly string[] =>
  side !== null && 'value' in side ? [side.value].flat().filter(isText) : []

/** What stands in the program. `names`: of linked records, as far as they have come. */
export function sideText(
  side: ChangedCell['now'],
  path: string,
  table: ImportTable,
  names: ReadonlyMap<string, string>,
  words: Words,
): string {
  if (side === null) return words.t('import_empty')
  if ('text' in side) return side.text
  const column = [...table.columns, ...(table.others ?? [])].find((one) => one.path === path)
  if (column === undefined) return words.t('grid_unshown')
  if (column.type === 'link' || column.type === 'party')
    return idsIn(side)
      .map((id) => names.get(id) ?? '…')
      .join(', ')
  // The value alone, whatever its place in the record: as a cell of the table writes it.
  const row = { id: '', version: 0, key: '', values: { value: side.value }, closed: [] }
  const alone = { ...column, path: 'value' }
  delete (alone as { top?: unknown }).top
  const context = { ...words, lists: table.lists }
  return cellText(cellView(row, alone, context), context) ?? words.t('import_empty')
}

/** What the button of a comparison does with what is ticked. */
export function writeText({ compared, then }: ImportState, { t, locale }: Words): string {
  const sum = (what: 'toWrite' | 'toAsk' | 'toTakeBack' | 'toClear'): number =>
    (compared?.[what] ?? 0) + (then?.compared?.[what] ?? 0)
  const n = (count: number): string => countText(count, locale)
  const [written, asked, back] = [sum('toWrite'), sum('toAsk'), sum('toTakeBack')]
  const gone = sum('toClear')
  if (asked + written === 0 && back > 0) return t('import_take_back', { n: n(back) })
  const sent = written > 0 || asked === 0 ? t('import_write', { n: n(written) }) : null
  const both = { n: n(written), m: n(asked) }
  const plain =
    asked === 0
      ? (sent ?? '')
      : sent === null
        ? t('import_ask', { n: n(asked) })
        : t('import_write_and_ask', both)
  const text = gone === 0 ? plain : t('import_and_clear', { text: plain, n: n(gone) })
  return back === 0 ? text : t('import_and_take_back', { text, n: n(back) })
}

/** Of the whole upload, as the server sums it up; by an answer without the sums, of this window alone. */
export function askedSoFar(...uploads: readonly (Pick<ImportState, 'run' | 'written'> | null)[]): {
  readonly proposed: number
  readonly withdrawn: number
} {
  const sum = (of: (one: Pick<ImportState, 'run' | 'written'>) => number): number =>
    uploads.reduce((all, one) => all + (one === null ? 0 : of(one)), 0)
  return {
    proposed: sum(({ run, written }) => run?.asked?.proposed ?? written?.proposed ?? 0),
    withdrawn: sum(({ run }) => run?.asked?.withdrawn ?? 0),
  }
}
