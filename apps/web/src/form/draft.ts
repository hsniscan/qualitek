import { sentenceOf, type JsonObject } from '@qualitek/engine/records'
import { readCell } from '../grid/write/read-cell.ts'
import type { Locale } from '../messages.ts'
import type { Draft, Entry, FormDefinition, FormField } from './types.ts'

// What stands in the window, and what it comes to: the values of a request, what is wrong, the sentence.
// Whether a value may be stored is said by the engine; that two ends are in order and that a record says
// anything at all follows from the definition (`ranges`, `oneOf`), never from a kind of record.

export const keyOf = ({ path, item }: Pick<FormField, 'path' | 'item'>): string =>
  item === undefined ? path : `${path}[${item}]`

export const fieldsOf = (form: FormDefinition): readonly FormField[] =>
  form.sections.flatMap(({ fields }) => fields)

const TYPED: ReadonlySet<string> = new Set(['text', 'long_text', 'number'])
export const isWritable = ({ rule }: FormField): boolean =>
  TYPED.has(rule.type) || rule.type === 'choice'

export const isEmptyEntry = (entry: Entry | undefined): boolean =>
  entry === undefined || (typeof entry === 'string' ? entry.trim() === '' : entry.length === 0)

export const isDirty = (draft: Draft): boolean =>
  Object.values(draft).some((entry) => !isEmptyEntry(entry))

type Read =
  { readonly value: string | number | readonly string[] | null } | { readonly code: string }

/** A number or a text, read as a cell of the table is (grid/write/read-cell.ts). */
function readTyped(text: string, { rule }: FormField, locale: Locale): Read {
  // The day is asked only of a date, and the window writes none yet (isWritable).
  const read = readCell(text, rule, { locale, today: '' })
  if (read.kind === 'refused') return { code: read.code }
  const value = read.kind === 'value' ? read.value : null
  return { value: typeof value === 'string' || typeof value === 'number' ? value : null }
}

function readEntry(field: FormField, entry: Entry | undefined, locale: Locale): Read {
  const { rule } = field
  if (!isWritable(field)) return rule.required ? { code: 'required' } : { value: null }
  if (rule.type !== 'choice') {
    return readTyped(typeof entry === 'string' ? entry : '', field, locale)
  }
  const chosen = typeof entry === 'object' ? entry : []
  const [first] = chosen
  if (first === undefined) return rule.required ? { code: 'required' } : { value: null }
  return { value: rule.many === true ? chosen : first }
}

/** `{ size: 2, rates: { first: { percent: 10 } } }`: as a request carries the values of a record. */
function nested(
  found: readonly (readonly [FormField, string | number | readonly string[]])[],
): JsonObject {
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
    ...Object.fromEntries(plain.map(([{ path }, value]) => [path, value])),
    ...Object.fromEntries([...groups].map(([id, items]) => [id, Object.fromEntries(items)])),
  }
}

export interface ReadDraft {
  /** Only what is filled in; what could not be read is not in it. */
  readonly values: JsonObject
  /** The same for the sentence: what could not be read stands in it as it was typed, so that nothing is said. */
  readonly said: JsonObject
  /** By the key of the field. */
  readonly problems: ReadonlyMap<string, string>
  /** The `from` of every range whose ends are the wrong way round. */
  readonly reversed: ReadonlySet<string>
  readonly saysNothing: boolean
}

/** `locale`: in which "1.250" is read; in one language it may be a thousand. */
export function readDraft(form: FormDefinition, draft: Draft, locale: Locale): ReadDraft {
  const fields = fieldsOf(form)
  const all = fields.map((field) => [field, readEntry(field, draft[keyOf(field)], locale)] as const)
  const good = all.flatMap(([field, read]) =>
    'value' in read && read.value !== null ? [[field, read.value] as const] : [],
  )
  const unread = all.flatMap(([field, read]) => {
    const entry = draft[keyOf(field)]
    return 'code' in read && entry !== undefined && !isEmptyEntry(entry)
      ? [[field, entry] as const]
      : []
  })
  const numberAt = (path: string): number | null => {
    const value = good.find(([field]) => keyOf(field) === path)?.[1]
    return typeof value === 'number' ? value : null
  }
  const reversed = form.ranges.filter(({ from, to }) => {
    const [least, most] = [numberAt(from), numberAt(to)]
    return least !== null && most !== null && least > most
  })
  return {
    values: nested(good),
    said: nested([...good, ...unread]),
    problems: new Map(all.flatMap(([f, read]) => ('code' in read ? [[keyOf(f), read.code]] : []))),
    reversed: new Set(reversed.map(({ from }) => from)),
    saysNothing:
      form.oneOf.length > 0 &&
      // one that could not be read is told as such, not as missing
      ![...good, ...unread].some(([{ path }]) => form.oneOf.includes(path)),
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
