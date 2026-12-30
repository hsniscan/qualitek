/** Ordered places of a link (decision 0019 §2): their number is 'max', and a path names one as field[i]. */
import { pyStr, truthy } from '../json/py.ts'
import { arr, get, has, isString } from '../json/value.ts'
import type { JsonObject } from '../json/value.ts'
import { placeNames } from '../place-names.ts'
import type { PlaceName, PlaceText } from '../place-names.ts'
import { err } from './state.ts'
import type { State } from './state.ts'

/** `nested`: the field is inside a field group, a table or another link's 'through'. */
export function checkSlots(v: State, where: string, f: JsonObject, nested: boolean): void {
  if (!truthy(get(f, 'slots'))) {
    if (has(f, 'slot_labels'))
      err(v, where, 'slot_labels_without_slots', "'slot_labels' needs slots: true")
    return
  }
  if (!truthy(get(f, 'many')) || !truthy(get(f, 'max')))
    err(v, where, 'link_slots_without_many_or_max', "'slots' needs many: true and max")
  else if (has(f, 'slot_labels')) checkSlotLabels(v, where, f)
  if (!nested) return
  const message =
    "'slots' is only for a link field of the record type itself, not inside a field group, a table or a link's 'through'"
  err(v, where, 'link_slots_nested', message)
}

function checkSlotLabels(v: State, where: string, f: JsonObject): void {
  const names = placeNames(f)
  const max = get(f, 'max')
  if (names.length !== max) {
    const message = `'slot_labels' has ${String(names.length)} names for ${pyStr(max)} places`
    err(v, where, 'slot_labels_count', message)
  }
  for (const lang of arr(v.langs).filter(isString)) {
    for (const name of repeated(names.map(({ full }) => full[lang])))
      err(v, `${where}.slot_labels`, 'slot_labels_same_name', `two places are called '${name}'`)
  }
  // any two may come to stand side by side: a new place has the last number, whatever group it is in
  names.forEach((left, i) => {
    names.slice(i + 1).forEach((right, j) => {
      checkSameGroups(v, `${where}.slot_labels`, [i + 1, i + j + 2], [left, right])
    })
  })
}

/** Two groups that one language calls the same would stand under one heading there, and under two elsewhere. */
function checkSameGroups(
  v: State,
  where: string,
  places: readonly [number, number],
  pair: readonly [PlaceName, PlaceName],
): void {
  const langs = arr(v.langs).filter(isString)
  const [left, right] = pair.map((name) => name.group ?? {}) as [PlaceText, PlaceText]
  if (langs.some((lang) => left[lang] === undefined || right[lang] === undefined)) return
  const one = langs.find((lang) => left[lang] === right[lang])
  const two = langs.find((lang) => left[lang] !== right[lang])
  if (one === undefined || two === undefined) return
  const message = `places ${places.join(' and ')} are in one group in '${one}' and in two in '${two}'`
  err(v, where, 'slot_groups_differ', message)
}

/** Every text that stands in the list more than once, each of them once. */
function repeated(texts: readonly (string | undefined)[]): readonly string[] {
  return [...new Set(texts)].filter(
    (text): text is string => text !== undefined && texts.indexOf(text) !== texts.lastIndexOf(text),
  )
}
