import type { ColumnEffect, DesignColumn, TableDesign, TableLayout } from '../api/views-client.ts'
import { errorText } from '../auth/FormAlert.tsx'
import type { ApiError, ErrorCode } from '../api/contract.ts'
import { numberText } from '../grid/cell-value.ts'
import type { GridColumn, Label } from '../grid/types.ts'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { columnsAt, isGroup, type ColumnDraft, type Wrong } from './column-draft.ts'
import type { Change, ChangeShown, DesignSeen, Said } from './design-state.ts'
import { sayDesign, type DesignMessageKey } from './messages-design.ts'
import { writtenIn } from './option-draft.ts'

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
export function typeText(
  { type, unit }: Pick<GridColumn, 'type' | 'unit'>,
  locale: Locale,
): string {
  const say = sayDesign(locale)
  const key = TYPE_KEYS[type]
  if (key === undefined) return ''
  return unit === undefined ? say(key) : say('type_with_unit', { type: say(key), unit })
}

/** Under the name of a column in the list. `added`: the one that was added a moment ago. */
export function rowText(
  { place, isKey, isCustom, of }: DesignColumn,
  columns: readonly GridColumn[],
  added: readonly string[],
  locale: Locale,
): string {
  const say = sayDesign(locale)
  if (of !== undefined) return say('of_other')
  const those = columnsAt(place, columns)
  if (isGroup(place))
    return those.length === 0 ? '' : say('columns_in', { n: String(those.length) })
  const [only] = those
  if (only === undefined) return ''
  const type = typeText(only, locale)
  if (added.includes(place)) return say('just_added', { type })
  if (isKey === true) return say('in_number', { type })
  return isCustom === true ? say('of_project', { type }) : type
}

/** Every column at a place of the list starts hidden for everybody. */
export function isHiddenForAll({ place }: DesignColumn, { columns, hidden }: TableLayout): boolean {
  const those = columnsAt(place, columns)
  return those.length > 0 && those.every(({ path }) => hidden.includes(path))
}

const WHY_KEYS = {
  repeated: 'fixed_repeated',
  linked: 'fixed_linked',
  program: 'fixed_program',
} as const
/** Why a column has a name that cannot be changed here: what is so, and what follows or is behind it. */
export function fixedTexts(
  { place, why, of }: DesignColumn,
  columns: readonly GridColumn[],
  locale: Locale,
): readonly [string, string | null] {
  const say = sayDesign(locale)
  if (of !== undefined) return [say('fixed'), say('fixed_of', { name: labelText(of, locale, '') })]
  if (why === undefined) return [say('fixed'), null]
  if (why !== 'heading') return [say('fixed'), say(WHY_KEYS[why])]
  const n = columnsAt(place, columns).length
  const what = n > 1 ? say('fixed_heading', { n: String(n) }) : say('fixed_heading_plain')
  return [what, say('fixed_heading_text')]
}

/** The names of roles in one line, in the order of the page "Roller". */
export function rolesText(
  roles: readonly Readonly<ColumnEffect['sees'][number]>[],
  { t, locale }: Words,
): string {
  const { compare } = new Intl.Collator(locale, { numeric: true })
  return roles
    .map(({ role, label }) => labelText(label, locale, role))
    .toSorted(compare)
    .join(t('list_separator'))
}

/** In how many records the column is filled in; `n` is told apart, to stand out in the sentence. */
export function filledText(
  filled: number | null,
  locale: Locale,
): { readonly text: string; readonly n: string } {
  const say = sayDesign(locale)
  if (filled === null) return { text: say('filled_computed'), n: '' }
  if (filled === 0) return { text: say('filled_none'), n: '' }
  const key = filled === 1 ? 'filled_one' : 'filled_many'
  return { text: say('filled'), n: say(key, { n: numberText(filled, locale, undefined) }) }
}

/** So many records, by the sentence for many, for one and for none. */
export function placeCountText(
  filled: number,
  locale: Locale,
  [many, one, none = many]: readonly [DesignMessageKey, DesignMessageKey, DesignMessageKey?],
): string {
  const say = sayDesign(locale)
  if (filled === 0) return say(none)
  return filled === 1 ? say(one) : say(many, { n: numberText(filled, locale, undefined) })
}

/** "Side 1 ve Side 2": what stands under a heading of the list, each once. */
export function headingsAt(
  { place }: DesignColumn,
  { columns }: TableLayout,
  { t, locale }: Words,
): { readonly n: number; readonly names: string } {
  const tops = columnsAt(place, columns).flatMap(({ top }) => top ?? [])
  const names = [
    ...new Map(tops.map(({ id, label }) => [id, labelText(label, locale, id)])).values(),
  ]
  const last = names.at(-1)
  if (last === undefined || names.length < 2) return { n: names.length, names: last ?? '' }
  const first = names.slice(0, -1).join(t('list_separator'))
  return { n: names.length, names: sayDesign(locale)('names_and', { names: first, last }) }
}

/** Of every kind but another name: before now, taken back, and just done. */
const CHANGE_KEYS = {
  add: ['last', 'undone', 'added'],
  archive: ['last_archived', 'archive_undone', 'column_archived'],
  restore: ['last_restored', 'restore_undone', 'column_restored'],
  arrange: ['arranged', 'arrange_undone', 'arranged'],
  options: ['options_last', 'options_undone', 'options_changed'],
  places: ['places_last', 'places_undone', 'places_changed'],
} as const
/** What was done, in a sentence. */
export function changeText({ is, kind, label, old }: ChangeShown, locale: Locale): string {
  const say = sayDesign(locale)
  const name = labelText(label, locale, '')
  if (kind !== 'rename') {
    const [last, undone, done] = CHANGE_KEYS[kind]
    return say(is === 'last' ? last : is === 'undone' ? undone : done, { name })
  }
  if (is === 'undone')
    return old === null
      ? say('name_undone_plain')
      : say('name_undone', { was: labelText(old, locale, '') })
  if (old === null) return say('last_renamed_plain', { name })
  return say(is === 'last' ? 'last_renamed' : 'renamed', { name, was: labelText(old, locale, '') })
}
/** "1 sütun taşındı, 2 sütun herkes için gizlendi."; empty where nobody has said how many. */
function countsText(counts: ChangeShown['counts'], locale: Locale): string {
  if (counts === undefined) return ''
  const say = sayDesign(locale)
  const all = (['moved', 'hidden', 'shown'] as const).flatMap((what) => {
    const n = counts[what]
    if (n === 0) return []
    return [say(n === 1 ? `count_${what}_one` : `count_${what}`, { n: String(n) })]
  })
  return all.length === 0 ? '' : `${all.join(', ')}.`
}
/** And under it: how it is by now; empty where the sentence has said that. */
export function afterText({ is, kind, counts }: ChangeShown, locale: Locale): string {
  const say = sayDesign(locale)
  if (kind === 'arrange') return is === 'undone' ? '' : countsText(counts, locale)
  if (kind === 'options' || kind === 'places') return ''
  if (kind === 'add') return say(is === 'undone' ? 'undone_text' : 'added_text')
  if (kind === 'rename') return say(is === 'undone' ? 'name_undone_text' : 'renamed_text')
  if (is === 'undone') return ''
  return say(kind === 'archive' ? 'column_archived_text' : 'added_text')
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

/** So many options of a list are said, and then how many there are besides. */
const MOST_OPTIONS = 3
/** "Porosity, Slag inclusion, Lack of fusion ve 5 seçenek daha". */
export function optionsText(
  options: readonly Label[],
  { t, locale }: Words,
  most = MOST_OPTIONS,
): string {
  const names = options
    .slice(0, most)
    .map((label) => labelText(label, locale, ''))
    .join(t('list_separator'))
  const n = options.length - most
  return n <= 0 ? names : sayDesign(locale)('options_more', { names, n: String(n) })
}
export type ReadyList = NonNullable<TableDesign['lists']>[number]
/** What can be chosen in a new column: of a ready list the first ones, of what they wrote themselves every one. */
function choicesText(draft: ColumnDraft, lists: readonly ReadyList[], words: Words): string {
  if (draft.source === 'own') return writtenIn(draft.options).join(words.t('list_separator'))
  return optionsText(lists.find(({ id }) => id === draft.list)?.options ?? [], words)
}

/** What is written in the column: "Sayı, mm". */
export function kindText(draft: ColumnDraft, lists: readonly ReadyList[], words: Words): string {
  const { locale } = words
  const say = sayDesign(locale)
  const { type, unit, decimals } = draft
  const isWhole = type === 'number' && decimals === 0
  const name = isWhole ? say('whole_number') : typeText({ type: type ?? '' }, locale)
  const options = type === 'choice' ? choicesText(draft, lists, words) : ''
  if (type === 'number' && unit !== '') return say('type_with_unit', { type: name, unit })
  return options === '' ? name : say('type_with_options', { type: name, options })
}

/** What the column is and where it will stand, in a sentence. */
export function whatText(
  draft: ColumnDraft,
  effect: ColumnEffect,
  lists: readonly ReadyList[],
  words: Words,
): string {
  const { locale } = words
  const say = sayDesign(locale)
  const { type, after } = draft
  const what = kindText(draft, lists, words)
  const place = besideText({ after, label: effect.after }, locale)
  // English says it in the middle of a sentence.
  const inside = locale === 'en' ? place.charAt(0).toLowerCase() + place.slice(1) : place
  const text = say('effect_what', {
    ...{ type: what, table: labelText(effect.table, locale, '') },
    place: inside,
  })
  return type === 'party' ? `${text} ${say('party_only_said')}` : text
}

const WRONG_KEYS: Readonly<Record<Wrong['rule'], DesignMessageKey>> = {
  ...{ empty: 'name_empty', long: 'name_long', unseen: 'name_unseen', none: 'type_none' },
  same: 'name_same',
  ...{ unlisted: 'list_none', lost: 'list_lost', few: 'options_few', refused: 'options_refused' },
  ...{ option_long: 'option_long', option_unseen: 'option_unseen', option_same: 'option_same' },
}
const ERROR_KEYS: Readonly<Partial<Record<ErrorCode, DesignMessageKey>>> = {
  column_name_taken: 'name_taken',
  column_in_use: 'used',
  definition_changed: 'keeps_changing',
  definition_outdated: 'outdated',
  not_latest: 'not_latest',
  project_archived: 'archived',
  service_busy: 'busy',
}

/** Of a name that is taken: where it is, when the server says that. */
function takenText({ takenIn }: ApiError, locale: Locale): string | null {
  if (takenIn === undefined) return null
  const key = takenIn.kind === 'table' ? 'taken_table' : 'taken_records'
  return sayDesign(locale)(key, { name: labelText(takenIn.label, locale, '') })
}

/** Where the general sentence of a code speaks of a column that is added, or of what was typed. */
const OWN_KEYS: Readonly<
  Partial<Record<Change['is'], Readonly<Partial<Record<ErrorCode, DesignMessageKey>>>>>
> = {
  rename: { column_rejected: 'name_rejected' },
  archive: { column_not_removable: 'kept', definition_changed: 'keeps_changing_plain' },
  restore: {
    ...{ column_rejected: 'restore_rejected', table_full: 'restore_full' },
    definition_changed: 'keeps_changing_plain',
  },
  options: { definition_changed: 'keeps_changing_plain', column_rejected: 'options_refused' },
  places: {
    ...{ definition_changed: 'keeps_changing_plain', validation_failed: 'places_refused' },
    column_rejected: 'places_refused',
  },
  arrange: {
    ...{ validation_failed: 'layout_rejected', definition_changed: 'keeps_changing_plain' },
  },
}
/** `of`: what was asked for. */
export function errorOf(error: ApiError, { t, locale }: Words, of?: Change['is']): string {
  if (error.code === 'column_name_taken') {
    const text = takenText(error, locale)
    if (text !== null) return text
  }
  const say = sayDesign(locale)
  if (of === 'archive' && error.code === 'column_rejected')
    return `${say('not_allowed')} ${say('not_allowed_text')}`
  const key = (of && OWN_KEYS[of]?.[error.code]) ?? ERROR_KEYS[error.code]
  return key === undefined ? errorText(t, error) : say(key)
}

const UNKNOWN_KEYS = {
  adding: 'add_unknown',
  renaming: 'name_unknown',
  archiving: 'archive_unknown',
  restoring: 'restore_unknown',
  arranging: 'layout_unknown',
  saving_options: 'options_unknown',
  saving_places: 'places_unknown',
  undoing: 'undo_unknown',
} as const

const OPTION_KEYS: Readonly<
  Record<Extract<Said, { readonly is: 'option' }>['rule'], DesignMessageKey>
> = {
  ...{ empty: 'options_empty', long: 'option_long', unseen: 'option_unseen' },
  ...{ last: 'options_last_open', full: 'options_limit' },
  ...{ same: 'options_same', refused: 'options_refused' },
}

const PLACE_KEYS: Readonly<
  Record<Exclude<Extract<Said, { readonly is: 'place' }>['rule'], 'taken'>, DesignMessageKey>
> = {
  ...{ empty: 'places_name_empty', long: 'name_long', unseen: 'name_unseen' },
  same: 'places_same',
}

export function saidText(said: Said, words: Words): string {
  const say = sayDesign(words.locale)
  switch (said.is) {
    case 'wrong':
      return say(WRONG_KEYS[said.wrong.rule])
    case 'refused':
      // Taking a change back would turn off what a rule table has by now.
      if (said.by === 'undoing' && said.error.code === 'option_not_closable')
        return say('options_undo_kept')
      return errorOf(said.error, words, said.of)
    case 'unknown':
      return say(UNKNOWN_KEYS[said.by])
    case 'opened':
      return say('layout_opened', {
        names: said.columns
          .map(({ label, path }) => labelText(label, words.locale, path))
          .join(words.t('list_separator')),
      })
    case 'as_it_is':
      return say('layout_as_it_is')
    case 'last_shown':
      return say('layout_last_shown')
    case 'name_first':
      return say('layout_name_first')
    case 'carried':
      return say('layout_carried')
    case 'unopened': {
      const text = say('unopened', { names: rolesText(said.roles, words) })
      return said.isAgain ? `${say('again')} ${text}` : text
    }
    case 'option':
      return say(OPTION_KEYS[said.rule], { n: String(said.limit ?? '') })
    case 'place':
      return said.rule === 'taken'
        ? ((said.error && takenText(said.error, words.locale)) ?? say('places_taken'))
        : say(PLACE_KEYS[said.rule])
    case 'place_lost':
      return say('places_lost', { names: said.names.join(words.t('list_separator')) })
    case 'option_taken':
      return say(said.isOpen ? 'options_taken' : 'options_taken_closed', {
        name: labelText(said.like, words.locale, ''),
      })
    case 'option_kept':
      return say('options_kept_now', { names: said.names.join(words.t('list_separator')) })
    case 'option_lost': {
      const text = say('options_lost', { names: said.names.join(words.t('list_separator')) })
      return said.isAgain ? `${say('again')} ${text}` : text
    }
    case 'again':
    case 'moved':
    case 'gone':
    case 'returned':
      return say(said.is)
  }
}

/** Beside which box it is said; null: over the buttons. */
export function boxOf(said: Said | null): Wrong['at'] | 'places' | null {
  if (said?.is === 'wrong') return said.wrong.at
  if (said?.is === 'option' || said?.is === 'option_taken') return 'options'
  if (said?.is === 'place') return 'places'
  const isTaken = said?.is === 'refused' && said.error.code === 'column_name_taken'
  return isTaken ? 'label' : null
}

/** What a reader hears while something is on its way. */
export function workText({ work, isWaiting }: DesignSeen, locale: Locale): string | null {
  if (work === null) return null
  const key = isWaiting ? 'waiting' : work
  return sayDesign(locale)(key)
}
