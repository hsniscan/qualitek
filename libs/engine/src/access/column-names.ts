/**
 * What a column is called (decision 0021 §2, §4): the line above it, the one under that, and both in one for a place
 * where the column stands alone. The names are those of the definition; for the fields the engine adds, which have none
 * there, the words are kept here in both languages.
 */
import { placeNames } from '@qualitek/definition'
import type { AccessStep, JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, isString, str } from '@qualitek/definition/json'

/** Text per language. */
export type Label = Readonly<Record<string, string>>

/** The line above columns that belong together. */
export interface TopName {
  readonly id: string
  readonly label: Label
  /** Where it has little room: that of the option it stands for, if the definition writes one. */
  readonly short?: Label
}

export interface StepName {
  readonly label: Label
  /** Where it is told apart from the others of its kind: the item of a group, the group of a place. */
  readonly full: Label
  readonly top: TopName | null
}

type Words = readonly [tr: string, en: string]

/** As the page of the roles calls them (roles_field_ in the messages of the web application). */
const OF_RECORD: Readonly<Record<string, Words>> = {
  id: ['Kimlik', 'Id'],
  created_at: ['Kaydın açılma zamanı', 'When the record was opened'],
  created_by: ['Kaydı açan', 'Who opened the record'],
  updated_at: ['Son değişiklik zamanı', 'When it was last changed'],
  updated_by: ['Son değiştiren', 'Who changed it last'],
  parent: ['Bağlı olduğu üst kayıt', 'The record it belongs to'],
}
/** Of a table to which rows are added freely: they have no name but their place. */
const ROW: Words = ['satır', 'row']
const STATE: Words = ['şu anki hali', 'how it stands now']
const HOLDER: Words = ['şu an kimde', 'who has it now']
const OF_STEP: Readonly<Record<string, Words>> = {
  submitted_by: ['gönderen', 'submitted by'],
  submitted_at: ['gönderme zamanı', 'submitted at'],
  approved_by: ['onaylayan', 'approved by'],
  approved_at: ['onay zamanı', 'approved at'],
}

/** A text the definition writes in every language; null: it writes none. */
export function textOf(node: JsonValue | undefined): Label | null {
  const texts = entries(node).filter((one): one is [string, string] => isString(one[1]))
  return texts.length === 0 ? null : Object.fromEntries(texts)
}

export const labelOf = (node: JsonValue | undefined): Label => textOf(get(node, 'label')) ?? {}

/** In a language there is no word for, the English one. */
const wordIn = ([tr, en]: Words, lang: string): string => (lang === 'tr' ? tr : en)

const both = ([tr, en]: Words): Label => ({ tr, en })
const about = (of: Label, words: Words): Label =>
  Object.fromEntries(
    Object.entries(of).map(([lang, text]) => [lang, `${text}: ${wordIn(words, lang)}`]),
  )

/** Texts one after the other in one line, in the languages the last one has. */
export function inOneLine(parts: readonly Label[]): Label {
  const last = parts.at(-1) ?? {}
  const line = (lang: string): string =>
    parts.flatMap((part) => (Object.hasOwn(part, lang) ? [part[lang]] : [])).join(', ')
  return Object.fromEntries(Object.keys(last).map((lang) => [lang, line(lang)]))
}

/** The fields the workflows add to a record type, by name. */
function addedByWorkflows(definition: JsonObject, type: string): ReadonlyMap<string, Label> {
  const own = entries(get(definition, 'workflows'))
    .map(([, workflow]) => workflow)
    .filter((workflow) => get(workflow, 'record_type') === type)
  const named = own.flatMap((workflow): [JsonValue | undefined, Label][] => {
    const of = labelOf(workflow)
    const steps = arr(get(workflow, 'steps')).flatMap((step) =>
      Object.entries(OF_STEP).map(([what, words]): [JsonValue, Label] => [
        `${str(get(step, 'id')) ?? ''}_${what}`,
        about(labelOf(step), words),
      ]),
    )
    return [
      [get(workflow, 'state_field'), about(of, STATE)],
      [get(get(workflow, 'held_by'), 'field'), about(of, HOLDER)],
      ...steps,
    ]
  })
  return new Map(named.flatMap(([name, label]) => (isString(name) ? [[name, label]] : [])))
}

/** The field as the definition writes it; undefined when the engine adds it. */
export function defOf(
  definition: JsonObject,
  { type, path }: Pick<AccessStep, 'type' | 'path'>,
): JsonValue | undefined {
  const recordType = get(get(definition, 'record_types'), type)
  const [head = '', part] = path.split('.')
  if (part === undefined) return get(get(recordType, 'fields'), head)
  return get(get(get(get(recordType, 'field_groups'), head), 'fields'), part)
}

/** A row of a table inside a record: `item` is the option it stands for, or nothing the definition knows. */
export interface TableRow {
  readonly item: string
  /** From 0. */
  readonly position: number
}

/** What stands inside a field of a record: the extra field of a link, a row of a table and a cell in it. */
export interface InField {
  readonly type: string
  readonly field: string
  readonly part?: string | undefined
  readonly row?: TableRow | undefined
}

/** The extra field of a link or the column of a table, as the definition writes it. */
export function partDefOf(
  definition: JsonObject,
  { type, field, part = '' }: InField,
): JsonValue | undefined {
  const own = defOf(definition, { type, path: field })
  return get(get(own, 'through'), part) ?? get(get(own, 'columns'), part)
}

/** 'Readings, row 3, Value': all in one line, for the history, which tells of what no column shows. */
export function nameInField(definition: JsonObject, at: InField): Label {
  const own = defOf(definition, { type: at.type, path: at.field })
  const nameOfRow = ({ item, position }: TableRow): Label => {
    const list = get(get(definition, 'option_lists'), str(get(get(own, 'rows'), 'over')) ?? '')
    const option = arr(get(list, 'items')).find((one) => get(one, 'id') === item)
    if (option !== undefined) return labelOf(option)
    const number = String(position + 1)
    return Object.fromEntries(
      Object.keys(labelOf(own)).map((lang) => [lang, `${wordIn(ROW, lang)} ${number}`]),
    )
  }
  return inOneLine([
    labelOf(own),
    ...(at.row === undefined ? [] : [nameOfRow(at.row)]),
    ...(at.part === undefined ? [] : [labelOf(partDefOf(definition, at))]),
  ])
}

/** What the fields of a definition are called where a path stops at them. */
export function stepNames(definition: JsonObject): (step: AccessStep) => StepName {
  const added = new Map<string, ReadonlyMap<string, Label>>()
  const addedTo = (type: string): ReadonlyMap<string, Label> => {
    const known = added.get(type) ?? addedByWorkflows(definition, type)
    added.set(type, known)
    return known
  }
  const inGroup = (step: AccessStep, item: string): StepName => {
    const [group = ''] = step.path.split('.')
    const over = get(get(get(get(definition, 'record_types'), step.type), 'field_groups'), group)
    const list = get(get(definition, 'option_lists'), str(get(over, 'repeat_over')) ?? '')
    const option = arr(get(list, 'items')).find((one) => get(one, 'id') === item)
    const [top, short] = [labelOf(option), textOf(get(option, 'short'))]
    const label = labelOf(defOf(definition, step))
    return {
      ...{ label, full: inOneLine([top, label]) },
      top: { id: `${group}.${item}`, label: top, ...(short === null ? {} : { short }) },
    }
  }
  const inPlace = (def: JsonValue, field: string, index: number): StepName | null => {
    const places = placeNames(def)
    const place = places[index]
    if (place === undefined) return null
    const { group, label, full } = place
    if (group === null) return { label, full, top: null }
    // all places of a group stand side by side, so the first of them stands for it
    const same = JSON.stringify(entries(group))
    const first = places.findIndex(
      (one) => one.group && JSON.stringify(entries(one.group)) === same,
    )
    return { label, full, top: { id: `${field}#${String(first)}`, label: group } }
  }
  return (step) => {
    if (step.item !== null) return inGroup(step, step.item)
    const def = defOf(definition, step)
    const place = def !== undefined && step.index !== null && inPlace(def, step.path, step.index)
    if (place) return place
    // a field may be called as something every object has
    const words = Object.hasOwn(OF_RECORD, step.path) ? OF_RECORD[step.path] : undefined
    const engine = addedTo(step.type).get(step.path) ?? (words === undefined ? {} : both(words))
    const label = def === undefined ? engine : labelOf(def)
    return { label, full: label, top: null }
  }
}
