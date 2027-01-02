import { sentenceOf, type JsonObject } from '@qualitek/engine/records'
import { isNamed } from '../grid/write/cell-names.ts'
import { withValueAt, type SpotValue } from '../grid/write/cell-spot.ts'
import { spotOf } from '../grid/write/cell-writes.ts'
import { valueOfOption } from '../grid/write/editors/list-options.ts'
import { readCell, type CellValue } from '../grid/write/read-cell.ts'
import type { Locale } from '../messages.ts'
import { isWritable } from './fillable.ts'
import { namesIn } from './named-entry.ts'
import {
  fieldsOf,
  isEmptyValue,
  isSameEntry,
  isSameValue,
  keyOf,
  standsAt,
  type Stands,
} from './over-record.ts'
import type { Draft, Entry, FormDefinition, FormField } from './types.ts'

// What stands in the window, and what it comes to: the values of a request, what is wrong, the sentence.
// Whether a value may be stored is said by the engine; that two ends are in order and that a record says
// anything at all follows from the definition (`ranges`, `oneOf`), never from a kind of record.

export { fieldsOf, keyOf }

export const isEmptyEntry = (entry: Entry | undefined): boolean =>
  entry === undefined || (typeof entry === 'string' ? entry.trim() === '' : entry.length === 0)

const isSame = (one: Entry | undefined, other: Entry | undefined): boolean =>
  isSameEntry(one, other) || (isEmptyEntry(one) && isEmptyEntry(other))
/** `start`: what stood in the boxes to begin with. */
export const isDirty = (draft: Draft, start: Draft = {}): boolean =>
  Object.keys({ ...start, ...draft }).some((key) => !isSame(draft[key], start[key]))

type Read = { readonly value: CellValue | null } | { readonly code: string }

/** A number or a text, read as a cell of the table is (grid/write/read-cell.ts). */
function readTyped(text: string, { rule, column }: FormField, locale: Locale, today: string): Read {
  const read = readCell(text, rule, { locale, today })
  if (read.kind === 'refused') return { code: read.code }
  const value = read.kind === 'value' ? read.value : null
  if (column !== undefined) return { value }
  return { value: typeof value === 'string' || typeof value === 'number' ? value : null }
}

function readEntry(
  field: FormField,
  entry: Entry | undefined,
  locale: Locale,
  today: string,
): Read {
  const { rule, column } = field
  if (!isWritable(field)) return rule.required ? { code: 'required' } : { value: null }
  const isName = column !== undefined && isNamed(column)
  if (isName && namesIn(entry).typed !== '') return { code: 'not_chosen' }
  if (!isName && rule.type !== 'choice' && rule.type !== 'boolean') {
    return readTyped(typeof entry === 'string' ? entry : '', field, locale, today)
  }
  const chosen = typeof entry === 'object' ? entry : []
  const [first] = chosen
  if (first === undefined) return rule.required ? { code: 'required' } : { value: null }
  return { value: rule.many === true ? chosen : valueOfOption(rule, first) }
}

/** `{ size: 2, rates: { first: { percent: 10 } } }`: as a request carries the values of a record. */
function nested(found: readonly (readonly [FormField, CellValue | Entry])[]): JsonObject {
  const plain = found.filter(([{ item }]) => item === undefined)
  const groups = new Map<string, Map<string, Record<string, JsonObject[string]>>>()
  for (const [{ path, item }, value] of found) {
    if (item === undefined) continue
    const [group = '', name = ''] = path.split('.')
    const items = groups.get(group) ?? new Map<string, Record<string, JsonObject[string]>>()
    items.set(item, { ...items.get(item), [name]: value })
    groups.set(group, items)
  }
  return {
    ...Object.fromEntries(plain.map(([{ path }, value]) => [path, value as JsonObject[string]])),
    ...Object.fromEntries([...groups].map(([id, items]) => [id, Object.fromEntries(items)])),
  }
}

export interface ReadDraft {
  /** Only what is filled in; what could not be read is not in it. Of a record that is there, all that it will say. */
  readonly values: JsonObject
  /** The same for the sentence: what could not be read stands in it as it was typed, so that nothing is said. */
  readonly said: JsonObject
  /** By the key of the field. */
  readonly problems: ReadonlyMap<string, string>
  /** The `from` of every range whose ends are the wrong way round. */
  readonly reversed: ReadonlySet<string>
  readonly saysNothing: boolean
  /** Of a record that is there: what is another value now, null where it is emptied. That and nothing else is sent. */
  readonly changes: readonly SpotValue[]
  /** The keys of those and of what was typed and cannot be read. */
  readonly changed: ReadonlySet<string>
}

interface ReadField {
  readonly field: FormField
  readonly entry: Entry | undefined
  readonly read: Read
  /** It stands there as it did: whatever the rules say of it by now, it is not asked about. */
  readonly isAsBefore: boolean
}

function readField(
  field: FormField,
  entry: Entry | undefined,
  {
    stands,
    locale,
    today,
    again,
  }: {
    readonly stands: Stands | null
    readonly locale: Locale
    readonly today: string
    readonly again: ReadonlySet<string>
  },
): ReadField {
  if (stands === null)
    return { field, entry, read: readEntry(field, entry, locale, today), isAsBefore: false }
  const now = standsAt(stands.values, field)
  const asBefore = { read: { value: (now ?? null) as null }, isAsBefore: true }
  const isAgain = field.fixed === undefined && again.has(keyOf(field))
  if (!isAgain && (field.fixed !== undefined || isSameEntry(entry, stands.entries[keyOf(field)])))
    return { field, entry, ...asBefore }
  const read = readEntry(field, entry, locale, today)
  return !isAgain && 'value' in read && isSameValue(read.value, now)
    ? { field, entry, ...asBefore }
    : { field, entry, read, isAsBefore: false }
}

/** At 'group.field' of any item, or at 'field'. */
function hasAny(values: JsonObject, path: string): boolean {
  const [head = '', name] = path.split('.')
  const whole: unknown = values[head]
  if (name === undefined || typeof whole !== 'object' || whole === null)
    return name === undefined && !isEmptyValue(whole)
  return Object.values(whole).some((item: unknown) => {
    if (typeof item !== 'object' || item === null) return false
    return !isEmptyValue((item as Readonly<Record<string, unknown>>)[name])
  })
}

/**
 * `locale`: in which "1.250" is read; in one language it may be a thousand. `stands`: the record that is changed.
 * `again`: fields where something waits for a yes and the value that stands there was typed: that is sent too, and takes
 * back what waits, as in the table.
 */
export function readDraft(
  form: FormDefinition,
  draft: Draft,
  locale: Locale,
  stands: Stands | null = null,
  again: ReadonlySet<string> = new Set(),
): ReadDraft {
  const by = { stands, locale, again, today: form.today ?? '' }
  const all = fieldsOf(form).map((field) => readField(field, draft[keyOf(field)], by))
  const good = all.flatMap(({ field, read }) =>
    'value' in read && read.value !== null ? [[field, read.value] as const] : [],
  )
  const unread = all.flatMap(({ field, read, entry }) =>
    'code' in read && entry !== undefined && !isEmptyEntry(entry) ? [[field, entry] as const] : [],
  )
  /** Over the record, with what is not in the window as well. */
  const over = (some: readonly (readonly [FormField, unknown])[]): JsonObject =>
    all
      .filter(({ isAsBefore }) => !isAsBefore)
      .reduce<Readonly<Record<string, unknown>>>((values, { field }) => {
        const [, value = null] = some.find(([one]) => one === field) ?? []
        return withValueAt(values, { field: field.path, item: field.item, slot: field.slot }, value)
      }, stands?.values ?? {}) as JsonObject
  const [values, said] =
    stands === null
      ? [nested(good), nested([...good, ...unread])]
      : [over(good), over([...good, ...unread])]
  const numberAt = (path: string): number | null => {
    const value: unknown = values[path]
    return typeof value === 'number' ? value : null
  }
  const reversed = form.ranges.filter(({ from, to }) => {
    const [least, most] = [numberAt(from), numberAt(to)]
    return least !== null && most !== null && least > most
  })
  const others = all.filter(({ isAsBefore }) => !isAsBefore)
  return {
    ...{ values, said },
    problems: new Map(
      all.flatMap(({ field, read }) => ('code' in read ? [[keyOf(field), read.code]] : [])),
    ),
    reversed: new Set(reversed.map(({ from }) => from)),
    // one that could not be read is told as such, not as missing
    saysNothing: form.oneOf.length > 0 && !form.oneOf.some((path) => hasAny(said, path)),
    changes: others.flatMap(({ field: { path, item, slot, column }, read }) =>
      stands !== null && 'value' in read
        ? [
            {
              spot: (column && spotOf(column)) ?? { field: path, item, slot },
              value: read.value,
              ...(slot === undefined ? {} : { heading: column?.name }),
            },
          ]
        : [],
    ),
    changed: new Set(stands === null ? [] : others.map(({ field }) => keyOf(field))),
  }
}

export const isReady = ({ problems, reversed, saysNothing }: ReadDraft): boolean =>
  problems.size === 0 && reversed.size === 0 && !saysNothing

/** Whether the person sees every field the sentence can say. If not, there is no place for it either. */
export function canSay(form: FormDefinition): boolean {
  const seen = new Set(fieldsOf(form).map(({ path }) => path))
  return form.sentence?.paths.every((path) => seen.has(path)) === true
}

/** Null: there is nothing to say, or what is typed cannot be said; ends the wrong way round would read as a rule. */
export function sayDraft(
  form: FormDefinition,
  { said, reversed }: ReadDraft,
  lang: Locale,
): string | null {
  const seen = new Set(fieldsOf(form).map(({ path }) => path))
  if (form.sentence === null || reversed.size > 0) return null
  return sentenceOf(form.sentence, said, { lang, sees: (path) => seen.has(path) })
}

/** The section that says one of the values is needed: the first that has any; -1 where none is. */
export const sectionOfOne = (form: FormDefinition): number =>
  form.sections.findIndex(({ fields }) => fields.some(({ path }) => form.oneOf.includes(path)))
