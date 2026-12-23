/**
 * The sentence a form says about its record: 'reads_as' (port of tools/reads_as.py; decision 0023 §3). The sentence
 * itself is made by libs/engine/src/records/model/sentence.ts.
 */
import { pyStr } from '../json/py.ts'
import { arr, get, has, isString, strings } from '../json/value.ts'
import type { JsonValue, Maybe } from '../json/value.ts'
import { checkLabel } from './expressions.ts'
import { tryResolve } from './resolve.ts'
import { err, note } from './state.ts'
import type { FieldDef, Group, State } from './state.ts'

/** The name of a linked record, a person or a party is not known where the sentence is made. */
const SAID = ['text', 'number', 'choice']
const FIELD = /\{([a-z][a-z0-9_]*)\}/gu
/** In a group: the name of the current item, not a field. */
const ITEM_NAME = 'item'

interface Place {
  readonly rt: string
  readonly group: { readonly id: string; readonly def: Group } | null
}

export function checkReadsAs(v: State, where: string, rt: string, node: JsonValue): void {
  for (const key of ['parts', 'values'])
    arr(get(node, key)).forEach((entry, i) => {
      checkEntry(v, `${where}.${key}[${String(i)}]`, rt, entry)
    })
}

function checkEntry(v: State, where: string, rt: string, entry: JsonValue): void {
  const id = get(entry, 'group')
  const def = isString(id) ? v.groups.get(rt)?.get(id) : undefined
  if (id !== undefined && def === undefined) {
    err(v, where, 'unknown_field_group', `unknown field group '${pyStr(id)}' on '${rt}'`)
    return
  }
  const group = isString(id) && def !== undefined ? { id, def } : null
  if (group !== null) note(v, where, ['field', rt, group.id])
  const texts = arr(get(entry, 'texts')).map((text, i) => ({
    at: `${where}.texts[${String(i)}]`,
    names: checkText(v, `${where}.texts[${String(i)}]`, { rt, group }, text),
  }))
  texts.forEach(({ at, names }, i) => {
    const before = texts.slice(0, i)
    if (before.some((earlier) => earlier.names.every((name) => names.includes(name))))
      err(v, at, 'reads_as_never_used', 'never used: an earlier text needs no field beyond its own')
  })
  const leftOut = firstUnsaid(texts.map(({ names }) => names))
  if (leftOut === undefined) return
  const shown = leftOut.map((name) => `'${name}'`).join(', ')
  const message = `no text says exactly ${shown}; a record with a value only there could not be said`
  err(v, where, 'reads_as_not_said', message)
}

/** Fields no text says together and alone. Stops at the first: there are never more tries than texts and one. */
function firstUnsaid(texts: readonly (readonly string[])[]): readonly string[] | undefined {
  const fields = [...new Set(texts.flat())]
  const keyOf = (names: readonly string[]): string => names.toSorted().join(' ')
  const said = new Set(texts.map(keyOf))
  for (let size = 1; size <= fields.length; size += 1)
    for (const names of choose(fields, size)) if (!said.has(keyOf(names))) return names
  return undefined
}

/** Every `size` of the names, in their order (itertools.combinations). */
function* choose(names: readonly string[], size: number): Generator<readonly string[]> {
  if (size === 0) yield []
  else
    for (const [i, first] of names.slice(0, names.length - size + 1).entries())
      for (const rest of choose(names.slice(i + 1), size - 1)) yield [first, ...rest]
}

/** The fields of the record the sentence can say, without those of its groups. */
export function saidFields(v: State, node: JsonValue): ReadonlySet<string> {
  const all = ['parts', 'values'].flatMap((key) => arr(get(node, key)))
  const ofRecord = all.filter((entry) => !has(entry, 'group'))
  return new Set(
    ofRecord.flatMap((entry) => arr(get(entry, 'texts')).flatMap((t) => namesIn(v, t))),
  )
}

/** The names of the text in the first language of the project; the others name the same. */
function namesIn(v: State, text: JsonValue): readonly string[] {
  const lang = strings(v.langs).find((one) => has(text, one))
  return lang === undefined ? [] : fieldsIn(get(text, lang))
}

/** The fields of the text, without the name of the item. */
function checkText(v: State, where: string, place: Place, text: JsonValue): readonly string[] {
  checkLabel(v, where, text)
  const names = namesIn(v, text)
  const same = (lang: string): boolean => {
    const other = fieldsIn(get(text, lang))
    return other.length === names.length && other.every((name) => names.includes(name))
  }
  if (!strings(v.langs).every((lang) => !has(text, lang) || same(lang)))
    err(v, where, 'reads_as_languages_differ', 'the languages do not name the same fields')
  const fields = names.filter((name) => place.group === null || name !== ITEM_NAME)
  if (names.length > 0 && fields.length === 0)
    err(v, where, 'reads_as_only_item', 'names no field of the group')
  for (const name of fields) checkSaid(v, where, place, name)
  return fields
}

const fieldsIn = (text: Maybe): readonly string[] =>
  isString(text) ? [...new Set([...text.matchAll(FIELD)].map(([, name]) => name ?? ''))] : []

function checkSaid(v: State, where: string, { rt, group }: Place, name: string): void {
  let field: FieldDef | undefined
  if (group === null) {
    field = tryResolve(v, where, rt, name)?.fdef ?? undefined
  } else if (has(group.def.fields, name)) {
    field = group.def.fields[name] as FieldDef
  } else {
    err(v, where, 'reads_as_unknown_field', `'${name}' is not a field of group '${group.id}'`)
  }
  const type = pyStr(get(field, 'type'))
  if (field !== undefined && !SAID.includes(type)) {
    const message = `'${name}' cannot be said in a sentence (${type}); only text, number and choice fields can`
    err(v, where, 'reads_as_field_kind', message)
  }
}
