/**
 * A text that stands in a field it does not fit (decision 0034 §4a): `data.$text`, by path as an entry of `imports`
 * writes it. Pure. No id begins with `$`, so the name is never that of a field.
 */
import type { JsonObject } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import { LIMITS } from './limits.ts'
import { ownField } from './paths.ts'
import { cleanText, isLonger, isTooLong } from './text.ts'
import type { FoundField } from './paths.ts'
import type { RecordField, RecordModel } from './types.ts'

export const TEXTS = '$text'

/** As a row of the history says it: `item` is that of a group, or the place of a link, from 0. */
export interface TextPlace {
  readonly path: string
  readonly item: string | null
}

function holdsText({ field, index }: FoundField): boolean {
  switch (field.type) {
    // a rule writes it (decision 0030), or it holds links, rows or files of its own
    case 'closed':
    case 'file':
    case 'table':
    case 'group':
      return false
    // whose the record is: it says who sees it
    case 'party':
      return false
    case 'link':
      return field.many ? field.slots && index !== null : true
    case 'text':
    case 'long_text':
      // any text fits a field without a pattern
      return field.pattern !== null && field.byRule !== true
    default:
      return field.byRule !== true
  }
}

const isInKey = (model: RecordModel, field: RecordField): boolean =>
  model.key.some((part) => model.fields.get(part.field) === field)

function groupOf(model: RecordModel, item: string, field: RecordField): string | null {
  for (const [name, group] of model.fields) {
    const parts = group.type === 'group' ? [...(group.items.get(item)?.fields.values() ?? [])] : []
    if (parts.some((part) => part === field)) return name
  }
  return null
}

/** `path`: as in `$text`. Null: no text can stand there. */
export function textPlace(model: RecordModel, path: string): TextPlace | null {
  const found = ownField(model, path)
  if (found === null || !holdsText(found) || isInKey(model, found.field)) return null
  if (found.item !== null) {
    const group = groupOf(model, found.item, found.field)
    const part = path.slice(found.item.length + 1)
    return group === null ? null : { path: `${group}.${part}`, item: found.item }
  }
  if (found.index === null) return { path, item: null }
  const name = path.slice(0, path.indexOf('['))
  // one way to write a place: with '[01]' beside '[1]' it would hold two texts
  return path === `${name}[${String(found.index)}]`
    ? { path: name, item: String(found.index) }
    : null
}

/** Whether a text that does not fit may stand at the path. Neither a part of the number nor whose the record is. */
export const mayHoldText = (model: RecordModel, path: string): boolean =>
  textPlace(model, path) !== null

/** The way back; null: the field is gone, or can hold no text any more. */
export function textKeyOf(model: RecordModel, { path, item }: TextPlace): string | null {
  const [name = '', part] = path.split('.')
  let key = path
  if (item !== null) key = part === undefined ? `${name}[${item}]` : `${item}.${part}`
  const place = textPlace(model, key)
  return place?.path === path && place.item === item ? key : null
}

/** The texts of a record, by path. */
export function textsOf(data: JsonObject): Readonly<Record<string, string>> {
  const texts = data[TEXTS]
  if (!isObject(texts)) return {}
  return Object.fromEntries(
    Object.entries(texts).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  )
}

/** What is not seen of a text; the ends of its lines are spaces before. */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}]/gu

/** What the file says, as it is kept; null: nothing is left of it, or it is too long to stand in a cell. */
export function textToKeep(raw: string): string | null {
  if (isTooLong(raw, LIMITS.unfit)) return null
  const text = cleanText(cleanText(raw).replaceAll('\n', ' ').replace(INVISIBLE, ''))
  return text === '' || isLonger(text, LIMITS.unfit) ? null : text
}
