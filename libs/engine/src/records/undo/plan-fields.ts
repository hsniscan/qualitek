/**
 * The fields of one record as they are when an operation is undone (decision 0019 §6, "Değişmiş mi"): each goes back
 * when it still has the value the operation gave it, whoever wrote in between, and when its old value fits the
 * definition of today. An option out of use and a person who has left do fit: they stood there.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import type { Clock } from '../model/clock.ts'
import type { Condition } from '../model/condition.ts'
import { changedKeys } from '../model/data.ts'
import type { Place } from '../model/errors.ts'
import { evaluate } from '../model/evaluate.ts'
import { valueAt, withValues } from '../model/fills.ts'
import type { ValuePlace } from '../model/fills.ts'
import { fieldAtPlace } from '../model/place-field.ts'
import { recordReader } from '../model/reader.ts'
import type { RecordField, RecordModel } from '../model/types.ts'
import type { Change } from './changes.ts'
import { fits, same } from './fits.ts'
import { isInPair, planFills } from './plan-fills.ts'
import type { FillsAsked, FillsPlan } from './plan-fills.ts'
import { skip } from './skipped.ts'
import type { Skip } from './skipped.ts'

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

export type ValueChange = Change<ValuePlace>
export const isValueChange = (change: Change): change is ValueChange =>
  change.place.at === 'field' || change.place.at === 'group'

const itemOf = (place: ValuePlace): string | null => (place.at === 'group' ? place.groupItem : null)

/** `data` with the old values in their places. */
const undoneIn = (data: JsonObject, changes: readonly ValueChange[]): JsonObject =>
  withValues(
    data,
    changes.map(({ place, old }) => [place, old] as const),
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
  {
    clock,
    fills = null,
    unlessText = (needs) => needs,
  }: {
    readonly clock: Clock
    readonly fills?: FillsAsked | null
    /** plan-texts.ts */
    readonly unlessText?: (needs: IsNeeded) => IsNeeded
  },
): FieldsPlan {
  const skipped: Skip[] = []
  // what a rule writes goes with what it looks up by, and not by itself
  const isRuled = isInPair(fills?.fills ?? [])
  const withRules = (after: JsonObject): FillsPlan =>
    fills === null ? { after, filled: [], skipped: [] } : planFills(fills, { data, after, changes })
  let going = changes.filter((change) => {
    if (isRuled(change)) return false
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
    if (!same(valueAt(data, place), now)) return no('changed')
    return fits(field, old) || no('invalid')
  })
  // a field that would be left empty stays when it is needed; that may be what makes another one needed or not
  let ruled = withRules(undoneIn(data, going))
  for (;;) {
    const needs = unlessText(neededOn(model, ruled.after, clock))
    const empty = going.filter(({ place, old }) => {
      const field = fieldAtPlace(model, place)
      return old === null && field !== undefined && needs(field, itemOf(place))
    })
    if (empty.length === 0) break
    skipped.push(...empty.map(({ path, place }) => skip('invalid', path, itemOf(place))))
    going = going.filter((change) => !empty.includes(change))
    ruled = withRules(undoneIn(data, going))
  }
  const { after } = ruled
  return {
    ...{ after, data: changedKeys(data, after) },
    skipped: [...skipped, ...ruled.skipped],
    filled: going
      .filter(({ byEngine }) => byEngine)
      .map(({ path, place }) => (place.at === 'group' ? { path, item: place.groupItem } : { path }))
      .concat(ruled.filled),
  }
}
