import { sentenceOf, type JsonObject } from '@qualitek/engine/records'
import type { ReadRecord } from '../api/records-client.ts'
import { plainOf, valueAt } from '../grid/write/cell-spot.ts'
import { editText } from '../grid/write/edit-text.ts'
import type { CellValue } from '../grid/write/read-cell.ts'
import type { Locale } from '../messages.ts'
import { isWritable } from './fillable.ts'
import { shownValue } from './shown-value.ts'
import type { Draft, Entry, FormDefinition, FormField } from './types.ts'

// The window over a record that is there (decision 0023, NK-3 §4): what stands in its boxes before anybody types, which
// of them this person may write in this record, and what somebody else has changed meanwhile. It follows from what was
// read of the record and from the definition of the window, never from a kind of record.

type Read = Pick<ReadRecord, 'values' | 'closed' | 'can'>

/** What stands in the record as it was read last. */
export interface Stands {
  readonly values: JsonObject
  /** By the key of the field: as its box shows it. One that is not there is empty. */
  readonly entries: Draft
}

export const keyOf = ({ path, item }: { path: string; item?: string | undefined }): string =>
  item === undefined ? path : `${path}[${item}]`

export const fieldsOf = (form: FormDefinition): readonly FormField[] =>
  form.sections.flatMap(({ fields }) => fields)

export const standsAt = (
  values: JsonObject,
  { path, item }: Pick<FormField, 'path' | 'item'>,
): unknown => valueAt(values, { field: path, item })
export const isEmptyValue = (value: unknown): boolean => {
  const plain = plainOf(value)
  return plain === '' || plain === '[]'
}

function entryOf(field: FormField, value: unknown, locale: Locale): Entry | undefined {
  if (isEmptyValue(value) || !isWritable(field)) return undefined
  if (field.rule.type !== 'choice') return editText(value as CellValue, field.rule, locale)
  return Array.isArray(value) ? (value as readonly string[]) : [String(value)]
}

export function standsIn(form: FormDefinition, { values }: Read, locale: Locale): Stands {
  const entries = fieldsOf(form).flatMap((field) => {
    const entry = entryOf(field, standsAt(values as JsonObject, field), locale)
    return entry === undefined ? [] : [[keyOf(field), entry] as const]
  })
  return { values: values as JsonObject, entries: Object.fromEntries(entries) }
}

/** The order of several options says nothing. */
const plainEntry = (entry: Entry | undefined): string =>
  typeof entry === 'object' ? JSON.stringify(entry.toSorted()) : JSON.stringify(entry ?? '')
export const isSameEntry = (one: Entry | undefined, other: Entry | undefined): boolean =>
  plainEntry(one) === plainEntry(other) || ((one ?? '').length === 0 && (other ?? '').length === 0)

const plainSet = (value: unknown): string =>
  Array.isArray(value)
    ? plainOf((value as readonly unknown[]).map(String).toSorted())
    : plainOf(value)
export const isSameValue = (one: unknown, other: unknown): boolean =>
  (isEmptyValue(one) && isEmptyValue(other)) || plainSet(one) === plainSet(other)

const isIn = (paths: readonly string[], path: string): boolean =>
  paths.some((one) => one === path || path.startsWith(`${one}.`))

/**
 * The window as this person has it over this record: without what is closed to them on it, and with a text in place of
 * the box where they may not write. `typed`: fields they have typed into keep their box whatever has become of the
 * record since: what they typed does not go without a word. A range or a needed value that nobody could put right here
 * holds nothing up.
 */
export function formOver(
  form: FormDefinition,
  { values, closed, can }: Read,
  typed: ReadonlySet<string>,
  locale: Locale,
): FormDefinition {
  const isTyped = (field: FormField): boolean => typed.has(keyOf(field))
  const isOpen = (path: string): boolean => !isIn(closed, path)
  const isWritten = (field: FormField): boolean =>
    isWritable(field) && (isTyped(field) || can?.writable.includes(field.path) === true)
  const sections = form.sections
    .map((section) => ({
      ...section,
      fields: section.fields
        .filter((field) => isTyped(field) || isOpen(field.path))
        .map((field): FormField => {
          if (isWritten(field)) return field
          const value = standsAt(values as JsonObject, field)
          return { ...field, fixed: shownValue(field, value, locale, { withUnit: true }) }
        }),
    }))
    .filter(({ fields }) => fields.length > 0)
  const boxes = new Set(
    sections.flatMap(({ fields }) =>
      fields.flatMap(({ path, fixed }) => (fixed === undefined ? [path] : [])),
    ),
  )
  const { sentence, oneOf, ranges, lookups } = form
  return {
    ...{ ...form, sections },
    ranges: ranges.filter(
      ({ from, to }) => isOpen(from) && isOpen(to) && (boxes.has(from) || boxes.has(to)),
    ),
    oneOf: oneOf.some((path) => boxes.has(path)) ? oneOf : [],
    sentence: sentence?.paths.every(isOpen) === true ? sentence : null,
    lookups: lookups.filter(({ match }) =>
      match.every((one) => Object.values(one).every((path: string) => isOpen(path))),
    ),
  }
}

/** Something stands in the record that the window has no place for; it stays as it is. */
export const hasMore = ({ elsewhere = [] }: FormDefinition, { values, closed }: Read): boolean =>
  elsewhere.some(
    (spot) => !isIn(closed, spot.path) && !isEmptyValue(standsAt(values as JsonObject, spot)),
  )

/** What the record says in words as it stands. */
export function standingSentence(
  { sentence }: FormDefinition,
  { values }: Stands,
  lang: Locale,
): string | null {
  return sentence === null ? null : sentenceOf(sentence, values, { lang, sees: () => true })
}

/**
 * What an answer is to show of the record: the fields of the window, as a view names them, and then the columns of the
 * table. So many the server takes at most.
 */
const MOST_COLUMNS = 200
export function columnsOver(form: FormDefinition, columns: readonly string[]): readonly string[] {
  const asColumn = ({ path, item }: Pick<FormField, 'path' | 'item'>): string =>
    item === undefined ? path : `${item}.${path.split('.').slice(1).join('.')}`
  const own = [...fieldsOf(form), ...(form.elsewhere ?? [])].map(asColumn)
  return [...new Set([...own, ...columns])].slice(0, MOST_COLUMNS)
}

/** What somebody else has made of a field since the person has the window open. */
export type Mark =
  /** They have not typed there: what it says now is new, and this was there before; null: nothing was. */
  | { readonly is: 'new'; readonly before: string | null }
  /** What they typed stands in the box, and this is in the record. */
  | { readonly is: 'other'; readonly now: string }

export function markOf(
  field: FormField,
  {
    was,
    stands,
    entry,
  }: { readonly was: Stands; readonly stands: Stands; readonly entry: Entry | undefined },
  locale: Locale,
): Mark | null {
  const [before, now] = [standsAt(was.values, field), standsAt(stands.values, field)]
  if (isSameValue(before, now)) return null
  const isUntouched = field.fixed !== undefined || isSameEntry(entry, stands.entries[keyOf(field)])
  const isNothing = isEmptyValue(before) && field.emptyLabel === undefined
  return isUntouched
    ? { is: 'new', before: isNothing ? null : shownValue(field, before, locale) }
    : { is: 'other', now: shownValue(field, now, locale) }
}
