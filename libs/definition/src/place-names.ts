/**
 * What a place of a link with slots is called (decision 0019 §2). The one spot where a group and the name under it are
 * joined: a form, a filter, the heading of an Excel column, the history and a screen reader have a single line.
 */
import { arr, entries, get, isString } from './json/value.ts'
import type { JsonValue, Maybe } from './json/value.ts'

/** Text per language. */
export type PlaceText = Readonly<Record<string, string>>

export interface PlaceName {
  /** The upper line of a heading in two lines; null: the place is in no group. */
  readonly group: PlaceText | null
  /** The lower line, or the only one. */
  readonly label: PlaceText
  /** Both in one line: "Root, Welder 1". */
  readonly full: PlaceText
}

function textOf(label: Maybe): PlaceText {
  const texts = entries(label).filter((e): e is [string, string] => isString(e[1]))
  return Object.fromEntries(texts)
}

const eachOf = (label: PlaceText, change: (text: string, lang: string) => string): PlaceText =>
  Object.fromEntries(Object.entries(label).map(([lang, text]) => [lang, change(text, lang)]))

function nameOf(written: JsonValue): PlaceName {
  const label = textOf(get(written, 'label'))
  const group = get(written, 'group')
  if (group === undefined) return { group: null, label, full: label }
  const above = textOf(group)
  const joined = (text: string, lang: string): string =>
    Object.hasOwn(above, lang) ? `${above[lang] as string}, ${text}` : text
  return { group: above, label, full: eachOf(label, joined) }
}

/** The names of the places in their order; without `slot_labels` the name of the field and a number from 1. */
export function placeNames(field: JsonValue): readonly PlaceName[] {
  const written = arr(get(field, 'slot_labels'))
  if (written.length > 0) return written.map(nameOf)
  const max = get(field, 'max')
  if (get(field, 'slots') !== true || typeof max !== 'number') return []
  const own = textOf(get(field, 'label'))
  return Array.from({ length: max }, (_, i) => {
    const label = eachOf(own, (text) => `${text} ${String(i + 1)}`)
    return { group: null, label, full: label }
  })
}
