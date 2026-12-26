import type { ColumnEffect, TableDesign } from '../api/views-client.ts'
import { errorText } from '../auth/FormAlert.tsx'
import type { ErrorCode } from '../api/contract.ts'
import type { GridColumn } from '../grid/types.ts'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { columnsAt, isGroup, type ColumnDraft, type Wrong } from './column-draft.ts'
import type { DesignSeen, Said } from './design-run.ts'
import { sayDesign, type DesignMessageKey } from './messages-design.ts'

// The sentences of "Tabloyu düzenle" that are put together (decision 0031): what a column is, where it stands, and what
// came of a request. The general texts of a few codes speak of roles, or of a page; here they have their own.

export interface Words {
  readonly t: Translate
  readonly locale: Locale
}

const TYPE_KEYS: Readonly<Record<string, DesignMessageKey>> = {
  ...{ text: 'type_text', long_text: 'type_text', number: 'type_number', integer: 'type_number' },
  ...{ date: 'type_date', boolean: 'type_boolean', choice: 'type_choice', user: 'type_user' },
  ...{ party: 'type_party', link: 'type_link', file: 'type_file', photo: 'type_file' },
  ...{ computed: 'type_computed', rollup: 'type_computed', sequence: 'type_sequence' },
}

/** What is written in a column; nothing where there is no word for it. */
function typeText({ type, unit }: Pick<GridColumn, 'type' | 'unit'>, locale: Locale): string {
  const say = sayDesign(locale)
  const key = TYPE_KEYS[type]
  if (key === undefined) return ''
  return unit === undefined ? say(key) : say('type_with_unit', { type: say(key), unit })
}

/** Under the name of a place in the list. `added`: the column that was added a moment ago. */
export function placeText(
  after: string,
  columns: readonly GridColumn[],
  added: string | null,
  locale: Locale,
): string {
  const say = sayDesign(locale)
  const those = columnsAt(after, columns)
  if (isGroup(after))
    return those.length === 0 ? '' : say('columns_in', { n: String(those.length) })
  const [only] = those
  if (only === undefined) return ''
  const type = typeText(only, locale)
  return after === added ? say('just_added', { type }) : type
}

/** "Weld date sütununun sağında". */
export const besideText = (
  { after, label }: TableDesign['places'][number],
  locale: Locale,
): string =>
  sayDesign(locale)(isGroup(after) ? 'beside_group' : 'beside', {
    name: labelText(label, locale, after),
  })

const DECIMAL_KEYS = ['decimals_0', 'decimals_1', 'decimals_2', 'decimals_3'] as const
export const decimalsText = (decimals: number, locale: Locale): string =>
  sayDesign(locale)(DECIMAL_KEYS[decimals] ?? 'decimals_3')

/** What the column is and where it will stand, in a sentence. */
export function whatText(draft: ColumnDraft, effect: ColumnEffect, locale: Locale): string {
  const say = sayDesign(locale)
  const { type, unit, decimals, after } = draft
  const isWhole = type === 'number' && decimals === 0
  const name = isWhole ? say('whole_number') : typeText({ type: type ?? '' }, locale)
  const what = type === 'number' && unit !== '' ? say('type_with_unit', { type: name, unit }) : name
  const place = besideText({ after, label: effect.after }, locale)
  // English says it in the middle of a sentence.
  const inside = locale === 'en' ? place.charAt(0).toLowerCase() + place.slice(1) : place
  return say('effect_what', {
    ...{ type: what, table: labelText(effect.table, locale, '') },
    place: inside,
  })
}

const WRONG_KEYS: Readonly<Record<Wrong['rule'], DesignMessageKey>> = {
  ...{ empty: 'name_empty', long: 'name_long', unseen: 'name_unseen', none: 'type_none' },
}
const ERROR_KEYS: Readonly<Partial<Record<ErrorCode, DesignMessageKey>>> = {
  column_name_taken: 'name_taken',
  column_in_use: 'used',
  definition_changed: 'keeps_changing',
  definition_outdated: 'outdated',
  not_latest: 'not_latest',
  forbidden: 'forbidden',
  not_found: 'not_found',
  project_archived: 'archived',
  service_busy: 'busy',
}

export function errorOf(error: Parameters<typeof errorText>[1], { t, locale }: Words): string {
  const key = ERROR_KEYS[error.code]
  return key === undefined ? errorText(t, error) : sayDesign(locale)(key)
}

export function saidText(said: Said, words: Words): string {
  const say = sayDesign(words.locale)
  switch (said.is) {
    case 'wrong':
      return say(WRONG_KEYS[said.wrong.rule])
    case 'refused':
      return errorOf(said.error, words)
    case 'unknown':
      return say(said.by === 'adding' ? 'add_unknown' : 'undo_unknown')
    case 'again':
      return say('again')
    case 'moved':
      return say('moved')
  }
}

/** Beside which box it is said; null: over the buttons. */
export function boxOf(said: Said | null): 'label' | 'type' | null {
  if (said?.is === 'wrong') return said.wrong.at
  const isTaken = said?.is === 'refused' && said.error.code === 'column_name_taken'
  return isTaken ? 'label' : null
}

/** What a reader hears while something is on its way. */
export function workText({ work, isWaiting }: DesignSeen, locale: Locale): string | null {
  if (work === null) return null
  const key = isWaiting ? 'waiting' : work
  return sayDesign(locale)(key)
}
