/**
 * What a record says in one sentence (decision 0023 §3): 'reads_as' of its form. The words, with their endings, are
 * those of the definition; here are only the numbers, the lists of names and what is left out. The server and the
 * screen use the same function, on what is stored and on what is being filled in.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import {
  arr,
  entries,
  get,
  isArray,
  isNumber,
  isObject,
  isString,
  str,
  strings,
} from '@qualitek/definition/json'
import { deepClosed } from './frozen.ts'

type Texts = Readonly<Record<string, string>>

/** The names of the listed options or items, in every language, in the order of the list. */
type Names = readonly { readonly id: string; readonly texts: Texts }[]

type SaidField =
  | { readonly type: 'number'; readonly inInches: boolean }
  | { readonly type: 'choice'; readonly many: boolean; readonly names: Names }
  | { readonly type: 'text' }

interface Entry {
  readonly texts: readonly { readonly names: readonly string[]; readonly text: Texts }[]
  readonly fields: readonly { readonly name: string; readonly field: SaidField }[]
  readonly empty: Texts | null
  readonly group: { readonly id: string; readonly items: Names } | null
}

/** Plain JSON: the server sends it to the page as it is (access/form-definition.ts). */
export interface Sentence {
  readonly parts: readonly Entry[]
  readonly values: readonly Entry[]
  /** Every field it can say: 'field' or 'group.field'. */
  readonly paths: readonly string[]
  readonly languages: readonly string[]
}

export interface Reader {
  readonly lang: string
  readonly sees: (path: string) => boolean
}

const PLACEHOLDER = /\{([a-z][a-z0-9_]*)\}/gu
const ITEM_NAME = 'item'
/** Inches are measured to a sixteenth; the fractions people write. */
const SIXTEENTHS = 16

const textsOf = (value: JsonValue | undefined): Texts =>
  Object.fromEntries(entries(value).filter((one): one is [string, string] => isString(one[1])))

function namesOf(definition: JsonObject, list: JsonValue | undefined): Names {
  const found = isString(list) ? get(get(definition, 'option_lists'), list) : undefined
  const order = (item: JsonValue): number => {
    const value = get(item, 'order')
    return isNumber(value) ? value : 0
  }
  const items = arr(get(found, 'items')).toSorted((a, b) => order(a) - order(b))
  return items.map((item) => ({
    id: str(get(item, 'id')) ?? '',
    texts: textsOf(get(item, 'short') ?? get(item, 'label')),
  }))
}

function saidField(definition: JsonObject, def: JsonValue | undefined): SaidField {
  switch (get(def, 'type')) {
    case 'number':
      return { type: 'number', inInches: get(def, 'unit') === 'in' }
    case 'choice': {
      const names = namesOf(definition, get(def, 'options'))
      return { type: 'choice', many: get(def, 'many') === true, names }
    }
    default:
      return { type: 'text' }
  }
}

const placeholders = (text: string): readonly string[] => [
  ...new Set([...text.matchAll(PLACEHOLDER)].map(([, name = '']) => name)),
]

const languagesOf = (definition: JsonObject): readonly string[] =>
  strings(get(get(definition, 'project'), 'languages'))

function compileEntry(definition: JsonObject, type: JsonValue | undefined, node: JsonValue): Entry {
  const [first = ''] = languagesOf(definition)
  const groupId = get(node, 'group')
  const group = isString(groupId) ? get(get(type, 'field_groups'), groupId) : undefined
  const defs = get(group ?? type, 'fields')
  const texts = arr(get(node, 'texts')).map((one) => {
    const text = textsOf(one)
    // the validator: every language of the project names the same fields; others are not checked and never said
    const named = placeholders(text[first] ?? '')
    return { names: named.filter((name) => group === undefined || name !== ITEM_NAME), text }
  })
  const names = [...new Set(texts.flatMap((text) => text.names))]
  const empty = get(node, 'empty')
  return {
    texts,
    fields: names.map((name) => ({ name, field: saidField(definition, get(defs, name)) })),
    empty: empty === undefined ? null : textsOf(empty),
    group:
      group === undefined || !isString(groupId)
        ? null
        : { id: groupId, items: namesOf(definition, get(group, 'repeat_over')) },
  }
}

/** Null: the view has no sentence. Of a definition the validator let through, once per version. */
export function compileSentence(definition: JsonObject, viewId: string): Sentence | null {
  const view = get(get(definition, 'views'), viewId)
  const node = get(view, 'reads_as')
  const typeId = get(view, 'record_type')
  if (node === undefined || !isString(typeId)) return null
  const type = get(get(definition, 'record_types'), typeId)
  const entriesOf = (key: string): readonly Entry[] =>
    arr(get(node, key)).map((one) => compileEntry(definition, type, one))
  const [parts, values] = [entriesOf('parts'), entriesOf('values')]
  const paths = [...parts, ...values].flatMap(({ fields, group }) =>
    fields.map(({ name }) => (group === null ? name : `${group.id}.${name}`)),
  )
  return deepClosed({
    ...{ parts, values, paths: [...new Set(paths)] },
    languages: languagesOf(definition),
  })
}

const greatestDivisor = (a: number, b: number): number => (b === 0 ? a : greatestDivisor(b, a % b))

/** '3/4', '1 1/2'; null: a whole number, or no fraction that is written as one. */
function inchFraction(value: number): string | null {
  const parts = value * SIXTEENTHS
  if (value <= 0 || !Number.isInteger(parts) || Number.isInteger(value)) return null
  const [whole, rest] = [Math.floor(value), parts % SIXTEENTHS]
  const divisor = greatestDivisor(SIXTEENTHS, rest)
  const fraction = `${String(rest / divisor)}/${String(SIXTEENTHS / divisor)}`
  return whole === 0 ? fraction : `${String(whole)} ${fraction}`
}

function saidNumber(value: number, inInches: boolean, lang: string): string {
  const fraction = inInches ? inchFraction(value) : null
  if (fraction !== null) return fraction
  return new Intl.NumberFormat(lang, { useGrouping: false, maximumFractionDigits: 20 }).format(
    value,
  )
}

const isFilled = (value: JsonValue | undefined): value is JsonValue =>
  value !== undefined && value !== null && value !== '' && !(isArray(value) && value.length === 0)

/** Null: it is not a value of the field, or not all of it has a name (an option the list no longer has). */
function saidValue(field: SaidField, value: JsonValue, lang: string): string | null {
  switch (field.type) {
    case 'number':
      return isNumber(value) && Number.isFinite(value)
        ? saidNumber(value, field.inInches, lang)
        : null
    case 'text':
      return isString(value) ? value : null
    case 'choice': {
      const chosen = field.many ? arr(value) : [value]
      const known = chosen.every((id) => field.names.some((one) => one.id === id))
      if (!known || chosen.length === 0) return null
      const names = field.names
        .filter(({ id }) => chosen.includes(id))
        .map(({ texts }) => texts[lang] ?? '')
      return new Intl.ListFormat(lang, { type: 'conjunction' }).format(names)
    }
  }
}

/** What is said, none or one of it. Null: something is filled in that cannot be said, so nothing may be. */
type Said = readonly string[] | null

/** The first text whose fields all have a value, with the values in it. `item`: the name of the current item. */
function sayText(entry: Entry, data: JsonValue | undefined, lang: string, item?: string): Said {
  if (!isFilled(data)) return []
  if (!isObject(data)) return null
  const said = new Map<string, string>()
  for (const { name, field } of entry.fields) {
    const value = get(data, name)
    if (!isFilled(value)) continue
    const words = saidValue(field, value, lang)
    if (words === null) return null
    said.set(name, words)
  }
  if (said.size === 0) return []
  const found = entry.texts.find(({ names }) => names.every((name) => said.has(name)))
  if (found === undefined || found.names.length < said.size) return null
  const words = item === undefined ? said : new Map([...said, [ITEM_NAME, item]])
  // in one pass: braces inside a value are only text
  const fill = (_all: string, name: string): string => words.get(name) ?? ''
  return [(found.text[lang] ?? '').replace(PLACEHOLDER, fill)]
}

const together = (all: readonly Said[]): Said =>
  all.every((one) => one !== null) ? all.flat() : null

function sayEntry(entry: Entry, data: JsonObject, lang: string): Said {
  const { group } = entry
  if (group !== null) return sayItems(entry, get(data, group.id), group.items, lang)
  const said = sayText(entry, data, lang)
  return said?.length === 0 && entry.empty !== null ? [entry.empty[lang] ?? ''] : said
}

function sayItems(entry: Entry, data: JsonValue | undefined, items: Names, lang: string): Said {
  if (!isFilled(data)) return []
  if (!isObject(data)) return null
  const known = items.map(({ id, texts }) => sayText(entry, get(data, id), lang, texts[lang]))
  // of an item the list no longer has only nothing can be said
  const gone = entries(data).filter(([id]) => !items.some((one) => one.id === id))
  const lost = gone.some(([, values]) => sayText(entry, values, lang)?.length !== 0)
  return lost ? null : together(known)
}

/**
 * The sentence about these values, in the language of the reader; a language the definition does not have: in its first
 * one. Null: there is nothing to say, or not all of it can be said: the reader does not see one of the fields, or a
 * value has no name or no text. Without it the sentence would tell of more than the record does ("All of them"), and
 * for a hidden field the gap would tell of the field.
 */
export function sentenceOf(
  sentence: Sentence,
  data: JsonObject,
  { lang, sees }: Reader,
): string | null {
  if (!sentence.paths.every(sees)) return null
  const spoken = sentence.languages.includes(lang) ? lang : (sentence.languages[0] ?? lang)
  const say = (list: readonly Entry[]): Said =>
    together(list.map((entry) => sayEntry(entry, data, spoken)))
  const [parts, values] = [say(sentence.parts), say(sentence.values)]
  if (parts === null || values === null) return null
  const said = [parts.join(', '), values.join(', ')].filter((text) => text !== '')
  return said.length === 0 ? null : said.join(': ')
}
