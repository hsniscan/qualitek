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
    const groups = names.map(({ group }) => group?.[lang])
    // a heading over two places that do not touch would stand twice, or over a place of another group
    for (const group of repeated(groups.filter((g, i) => i === 0 || g !== groups[i - 1]))) {
      const message = `the places of group '${group}' are not side by side`
      err(v, `${where}.slot_labels`, 'slot_group_split', message)
    }
    for (const name of repeated(names.map(({ full }) => full[lang])))
      err(v, `${where}.slot_labels`, 'slot_labels_same_name', `two places are called '${name}'`)
  }
  names.slice(1).forEach((name, i) => {
    checkSameGroups(v, `${where}.slot_labels`, i + 1, [names[i], name])
  })
}

/** Two groups that one language calls the same would stand under one heading there, and under two elsewhere. */
function checkSameGroups(
  v: State,
  where: string,
  place: number,
  pair: readonly (PlaceName | undefined)[],
): void {
  const langs = arr(v.langs).filter(isString)
  const [left, right] = pair.map((name) => name?.group ?? {}) as [PlaceText, PlaceText]
  if (langs.some((lang) => left[lang] === undefined || right[lang] === undefined)) return
  const one = langs.find((lang) => left[lang] === right[lang])
  const two = langs.find((lang) => left[lang] !== right[lang])
  if (one === undefined || two === undefined) return
  const message = `places ${String(place)} and ${String(place + 1)} are in one group in '${one}' and in two in '${two}'`
  err(v, where, 'slot_groups_differ', message)
}

/** Every text that stands in the list more than once, each of them once. */
function repeated(texts: readonly (string | undefined)[]): readonly string[] {
  return [...new Set(texts)].filter(
    (text): text is string => text !== undefined && texts.indexOf(text) !== texts.lastIndexOf(text),
  )
}
