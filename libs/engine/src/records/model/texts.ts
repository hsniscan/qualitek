/**
 * A text that stands in a field it does not fit (decision 0034 §4a): `data.$text`, by path as an entry of `imports`
 * writes it. Pure. No id begins with `$`, so the name is never that of a field.
 */
import type { JsonObject } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import { ownField } from './paths.ts'
import type { TextChange } from './change-path.ts'
import { readField } from './place-field.ts'
import type { FoundField } from './paths.ts'
import { textToKeep } from './text-to-keep.ts'
import type { LinkField, RecordField, RecordModel } from './types.ts'

export { textToKeep }

export const TEXTS = '$text'

/** As a row of the history says it: `item` is that of a group, or the place of a link, from 0. */
export interface TextPlace {
  readonly path: string
  readonly item: string | null
}

function holdsText({ field: own, index }: FoundField): boolean {
  const field = readField(own)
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
      if (!field.many) return true
      // a list holds one text, for the whole of it; not where each link says something of its own beside it
      return field.slots ? index !== null : index === null && field.through.size === 0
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
  return found === null || !holdsText(found) || isInKey(model, found.field)
    ? null
    : placeAt(model, path, found)
}

function placeAt(model: RecordModel, path: string, found: FoundField): TextPlace | null {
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

/** A list of links without places: one text stands for the whole of it, and it may name several. */
export const isOpenList = (field: RecordField | undefined): field is LinkField =>
  field?.type === 'link' && field.many && !field.slots

/** As `textToKeep`, by what the field at the path is: the lines of a list stay apart. */
export function textKept(model: RecordModel, path: string, raw: string): string | null {
  const isList = isOpenList(ownField(model, path)?.field)
  return textToKeep(isList && LINE_END.test(raw) ? linesJoined(raw) : raw)
}
const LINE_END = /[\r\n\v\f\u0085\u2028\u2029]/u
const linesJoined = (raw: string): string =>
  raw
    .split(LINE_END)
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((line, n, all) => (n === all.length - 1 || /[;,]$/u.test(line) ? line : `${line};`))
    .join(' ')

/** Every field of a record a text could stand in, as a view and a filter name it. */
export const placesOf = (model: RecordModel): readonly string[] =>
  [...model.fields].flatMap(([name, field]) =>
    field.type === 'group'
      ? [...field.items].flatMap(([item, { fields }]) =>
          [...fields.keys()].map((part) => `${item}.${part}`),
        )
      : [name],
  )

/** The way back; null: the field is gone, or can hold no text any more. */
export function textKeyOf(model: RecordModel, at: TextPlace): string | null {
  const key = keyOfPlace(at)
  const place = textPlace(model, key)
  return place?.path === at.path && place.item === at.item ? key : null
}

/**
 * Of a text that stands, also where none could be written any more: a value written there still takes it away, and the
 * history says so. Null: the definition has no such field.
 */
export function standingPlace(model: RecordModel, path: string): TextPlace | null {
  const found = ownField(model, path)
  return found === null ? null : placeAt(model, path, found)
}

/** As the history calls the place (change-path.ts). */
export function textChange({ path, item }: TextPlace): TextChange {
  const [field = '', part] = path.split('.')
  if (item === null) return { at: 'text', field }
  return part === undefined
    ? { at: 'textSlot', field, slot: item }
    : { at: 'textPart', field, groupItem: item, part }
}

/** The way back from the history. */
export function placeOfText(change: TextChange): TextPlace {
  const { field: path } = change
  if (change.at === 'text') return { path, item: null }
  return change.at === 'textSlot'
    ? { path, item: change.slot }
    : { path: `${path}.${change.part}`, item: change.groupItem }
}

/** How `$text` calls the place, whether or not a text may stand there. */
export function keyOfPlace({ path, item }: TextPlace): string {
  const [name = '', part] = path.split('.')
  if (item === null) return path
  return part === undefined ? `${name}[${item}]` : `${item}.${part}`
}

/** `data` with these texts and no others; without the name when there is none. */
export function withTexts(data: JsonObject, texts: Readonly<Record<string, string>>): JsonObject {
  const rest = Object.fromEntries(Object.entries(data).filter(([name]) => name !== TEXTS))
  return Object.keys(texts).length === 0 ? rest : { ...rest, [TEXTS]: { ...texts } }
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
