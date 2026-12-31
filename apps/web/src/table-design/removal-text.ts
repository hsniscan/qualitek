import { KEPT_KINDS, type KeptBy } from '../api/contract.ts'
import type { StandingEffect } from '../api/views-client.ts'
import { numberText } from '../grid/cell-value.ts'
import { momentText } from '../grid/history/history-text.ts'
import type { Label } from '../grid/types.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import type { ArchivedColumn, ColumnSeen } from './design-state.ts'
import { typeText, type Words } from './design-text.ts'
import { sayDesign } from './messages-design.ts'

// The sentences about a column that is taken away or comes back (decision 0031, "6b-2'nin tarifi", Adım 7).

/** So many names of one kind are all said; of more only the first two, and how many there are besides. */
const MOST_NAMES = 3

/** What one thing is called that keeps a column; empty where nothing there has a name. */
function keptName({ kind, labels, part }: KeptBy, locale: Locale): string {
  const say = sayDesign(locale)
  const names = labels.map((label) => labelText(label, locale, '')).filter((name) => name !== '')
  const [outer = '', inner] = names
  if (outer === '') return ''
  if (part === 'new_row') return say('kept_new_row', { name: outer })
  if (part === 'section')
    return inner === undefined
      ? say('kept_section_plain', { form: outer })
      : say('kept_section', { form: outer, name: inner })
  // Of a rule the thing itself, as a column of the record; of a screen or a report the whole of it.
  return kind === 'rule' ? (names.at(-1) ?? '') : outer
}

/** What keeps a column, one line for each kind; then the columns that were taken away and look at it. */
export function keptLines(
  places: readonly KeptBy[],
  { t, locale }: Words,
): { readonly kinds: readonly string[]; readonly archived: readonly string[] } {
  const say = sayDesign(locale)
  const [gone, here] = [true, false].map((is) =>
    places.filter(({ part }) => (part === 'archived') === is),
  ) as [KeptBy[], KeptBy[]]
  const kinds = KEPT_KINDS.flatMap((kind) => {
    const those = here.filter((one) => one.kind === kind)
    if (those.length === 0) return []
    // The rows of each rule table are a line of their own.
    if (kind === 'rule_rows')
      return those.map((one) =>
        say('kept_rule_rows', { name: keptName(one, locale), n: String(one.rows ?? 0) }),
      )
    const heading = say(`kept_${kind}`)
    // What the column is itself has no name beside it.
    if (kind === 'identity' || kind === 'link' || kind === 'required') return [heading]
    const all = those.map((one) => keptName(one, locale))
    const names = [...new Set(all.filter((name) => name !== ''))]
    if (names.length === 0) return [heading]
    const n = names.length + all.filter((name) => name === '').length
    const shown = n > MOST_NAMES ? names.slice(0, 2) : names
    // A name with a comma in it is still to be told from the next one.
    const text = shown.join(shown.some((name) => name.includes(',')) ? '; ' : t('list_separator'))
    const rest = n - shown.length
    const told = rest === 0 ? text : say('kept_more', { names: text, n: String(rest) })
    return [say('kept_names', { kind: heading, names: told })]
  })
  const archived = gone.map(({ labels }) => {
    const name = labelText(labels.at(-1) ?? {}, locale, '')
    return name === '' ? say('kept_archived_plain') : say('kept_archived', { name })
  })
  return { kinds, archived: [...new Set(archived)] }
}

/** The same of an option, whose place is also in a column that was taken away: a line for each. */
export function usedLines(places: readonly KeptBy[], { t, locale }: Words): readonly string[] {
  const { kinds } = keptLines(
    places.filter(({ part }) => part !== 'archived'),
    { t, locale },
  )
  const archived = places
    .filter(({ part }) => part === 'archived')
    .map(({ labels }) => labelText(labels.at(-1) ?? {}, locale, ''))
  if (archived.length === 0) return kinds
  const name = [...new Set(archived)].join(t('list_separator'))
  return [...kinds, sayDesign(locale)('kept_option_archived', { name })]
}

/** In how many records a column is filled in, over the summary. */
export function countText(filled: number | null, locale: Locale): string {
  const say = sayDesign(locale)
  if (filled === null) return say('in_computed')
  if (filled === 0) return say('in_no_record')
  if (filled === 1) return say('in_one_record')
  return say('in_records', { n: numberText(filled, locale, undefined) })
}
/** The same of the column whose page is still read. */
export function countedText(column: ColumnSeen | null, locale: Locale): string {
  if (column === null || column.page === null)
    return sayDesign(locale)(column?.isReading === true ? 'in_reading' : 'in_unread')
  return countText(column.page.filled, locale)
}

const PLACE_KEYS = {
  filter: 'place_filter',
  form: 'place_form',
  queue: 'place_queue',
} as const
/** Everything a column goes from or comes back to: its tables by name, and what else shows it. */
function placesOf({ tables, places }: StandingEffect, locale: Locale): readonly string[] {
  const say = sayDesign(locale)
  const names = tables.map((label) => labelText(label, locale, '')).filter((name) => name !== '')
  const [only = ''] = names
  const all = names.length > 1 ? say('more_tables', { names: listed(names, locale) }) : null
  return [
    ...(only === '' ? [] : [all ?? say('one_table', { name: only })]),
    ...(['filter', 'form', 'queue'] as const)
      .filter((one) => places.includes(one))
      .map((one) => say(PLACE_KEYS[one])),
  ]
}
/** "a, b ve c". */
const listed = (all: readonly string[], locale: Locale): string =>
  new Intl.ListFormat(locale === 'tr' ? 'tr' : 'en-GB', { type: 'conjunction' }).format(all)
/** English begins with a small letter in the middle of a sentence, and not at the start of one. */
const capital = (text: string, locale: Locale): string =>
  text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)

export function goesFrom(effect: StandingEffect, locale: Locale): string {
  const say = sayDesign(locale)
  const all = listed([...placesOf(effect, locale), say('place_history')], locale)
  return say('archive_from', { places: locale === 'en' ? capital(all, locale) : all })
}
export const comesBackTo = (effect: StandingEffect, { t, locale }: Words): string =>
  sayDesign(locale)('restore_places', {
    places: placesOf(effect, locale).join(t('list_separator')),
  })

/** Under the name of a column that was taken away: what is written in it, and in how many records. */
export function archivedText({ type, unit, filled }: ArchivedColumn, locale: Locale): string {
  const say = sayDesign(locale)
  const what = typeText({ type, ...(unit === undefined ? {} : { unit }) }, locale)
  if (filled === null) return what === '' ? say('in_computed') : what
  if (what === '') return countText(filled, locale)
  if (filled === 0) return say('archived_empty', { type: what })
  if (filled === 1) return say('archived_one', { type: what })
  return say('archived_filled', { type: what, n: numberText(filled, locale, undefined) })
}
/**
 * Who took it away and when; only when, where they have no name here any more. One that came with the template says
 * that instead.
 */
export function takenText({ by, at }: ArchivedColumn, locale: Locale, timeZone: string): string {
  if (at === null) return sayDesign(locale)('archived_with_template')
  const when = momentText(at, locale, timeZone)
  return by === null ? when : sayDesign(locale)('archived_by', { name: by, when })
}

export const nameOf = (label: Label, locale: Locale): string => labelText(label, locale, '')
