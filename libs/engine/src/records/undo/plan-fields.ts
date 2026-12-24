/**
 * The fields of one record as they are when an operation is undone (decision 0019 §6, "Değişmiş mi"): each goes back
 * when it still has the value the operation gave it, whoever wrote in between, and when its old value fits the
 * definition of today. An option out of use and a person who has left do fit: they stood there.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import type { Clock } from '../model/clock.ts'
import type { Condition } from '../model/condition.ts'
import { changedKeys, dataAfter } from '../model/data.ts'
import type { Place } from '../model/errors.ts'
import { evaluate } from '../model/evaluate.ts'
import { fieldAtPlace } from '../model/place-field.ts'
import { recordReader } from '../model/reader.ts'
import type { PartField, RecordField, RecordModel } from '../model/types.ts'
import { checkValue, sameValue } from '../model/values.ts'
import type { Change, FieldPlace } from './changes.ts'
import { skip } from './skipped.ts'
import type { Skip } from './skipped.ts'

export const same = (a: JsonValue | null | undefined, b: JsonValue | null | undefined): boolean =>
  sameValue(a ?? undefined, b ?? undefined)

/** Whether the field may hold the value again; that it is needed and would be empty is asked with the whole record. */
export function fits(field: PartField, old: JsonValue | null): boolean {
  if (field.type === 'closed') return false
  if (old === null) return true
  const checked = checkValue(field, old, old)
  return 'value' in checked && same(checked.value, old)
}

/** Whether a required field is asked for on the record; not when that cannot be told. */
export type IsNeeded = (field: RecordField, item?: string | null) => boolean

export const neededOn =
  (model: RecordModel, data: JsonObject, clock: Clock): IsNeeded =>
  (field, item = null) => {
    if (!field.required) return false
    const when: Condition | null = field.visibleWhen
    if (when === null) return true
    const asked = { model, data, links: new Map(), isNew: false, wrong: [], awaited: null }
    return evaluate(when, { read: recordReader(asked)(item), clock }) === true
  }

type ValuePlace = Extract<FieldPlace, { readonly at: 'field' | 'group' }>
export type ValueChange = Change<ValuePlace>
export const isValueChange = (change: Change): change is ValueChange =>
  change.place.at === 'field' || change.place.at === 'group'

const itemOf = (place: ValuePlace): string | null => (place.at === 'group' ? place.groupItem : null)

const valueIn = (data: JsonObject, place: ValuePlace): JsonValue | undefined =>
  place.at === 'field'
    ? get(data, place.field)
    : get(get(get(data, place.field), place.groupItem), place.part)

/** `data` with the old values in their places. */
const undoneIn = (data: JsonObject, changes: readonly ValueChange[]): JsonObject =>
  dataAfter(
    data,
    changes.map(({ place, old }) => ({
      ...(place.at === 'group'
        ? { group: place.field, item: place.groupItem }
        : { group: null, item: null }),
      parts: { written: { [place.at === 'group' ? place.part : place.field]: old }, filled: {} },
    })),
  )

export interface FieldsPlan {
  /** The keys of `data` that change, each with its new value; null: the key goes. */
  readonly data: Readonly<Record<string, JsonValue | null>>
  readonly after: JsonObject
  /** Those the engine had written. */
  readonly filled: readonly Place[]
  readonly skipped: readonly Skip[]
}

export function planFields(
  model: RecordModel,
  data: JsonObject,
  changes: readonly ValueChange[],
  clock: Clock,
): FieldsPlan {
  const skipped: Skip[] = []
  let going = changes.filter((change) => {
    const { place, path, old, now } = change
    const field = fieldAtPlace(model, place)
    if (field === undefined) {
      skipped.push({ code: 'field_gone', place: null })
      return false
    }
    const no = (code: 'changed' | 'invalid'): false => {
      skipped.push(skip(code, path, itemOf(place)))
      return false
    }
    if (field.type === 'link' || field.type === 'table' || field.type === 'group')
      return no('invalid')
    if (!same(valueIn(data, place), now)) return no('changed')
    return fits(field, old) || no('invalid')
  })
  // a field that would be left empty stays when it is needed; that may be what makes another one needed or not
  for (;;) {
    const needs = neededOn(model, undoneIn(data, going), clock)
    const empty = going.filter(({ place, old }) => {
      const field = fieldAtPlace(model, place)
      return old === null && field !== undefined && needs(field, itemOf(place))
    })
    if (empty.length === 0) break
    skipped.push(...empty.map(({ path, place }) => skip('invalid', path, itemOf(place))))
    going = going.filter((change) => !empty.includes(change))
  }
  const after = undoneIn(data, going)
  return {
    ...{ after, skipped, data: changedKeys(data, after) },
    filled: going
      .filter(({ byEngine }) => byEngine)
      .map(({ path, place }) =>
        place.at === 'group' ? { path, item: place.groupItem } : { path },
      ),
  }
}
