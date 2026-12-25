/**
 * The rates a rule gives, when an operation is undone (decision 0030 §6). A value, its number and what the rule looked
 * up by belong together: the pair goes back as it was before the operation, or the rules of today say what it is with
 * the criteria the undoing leaves, or it stays. An old value is never put beside other criteria. Pure.
 *
 * Asked again whenever another field of the record turns out to stay as it is: that may be a criterion.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import type { Place } from '../model/errors.ts'
import { standsSince, writerOfDefault } from '../model/fill-history.ts'
import type { Past } from '../model/fill-history.ts'
import {
  filledPair,
  ownerOf,
  pairValues,
  samePair,
  samePlace,
  valueAt,
  withValues,
} from '../model/fills.ts'
import type { Fill, FillPair, Given, Owner, PairValues, ValuePlace } from '../model/fills.ts'
import type { Give } from '../write/fill-turns.ts'
import type { Change } from './changes.ts'
import { fits, same } from './fits.ts'
import { skip } from './skipped.ts'
import type { Skip } from './skipped.ts'

/** What is known of one record. */
export interface FillsAsked {
  /** Those the operation has touched: a criterion, or what the rule writes. */
  readonly fills: readonly Fill[]
  readonly give: Give
  readonly operation: string
  readonly pastOf: (place: ValuePlace) => Past
  /** What the operation left in a place it did not write; undefined: nobody has written there since. */
  readonly leftOf: (place: ValuePlace) => JsonValue | null | undefined
}

type ValueChange = Change<ValuePlace>
type ChangeAt = (place: ValuePlace) => ValueChange | undefined

/** Asked for every place of every pair, of each record several times. */
function changesByPlace(changes: readonly ValueChange[]): ChangeAt {
  const nameOf = (place: ValuePlace): string =>
    place.at === 'group' ? [place.field, place.part, place.groupItem].join(' ') : place.field
  const byName = new Map(changes.map((change) => [nameOf(change.place), change]))
  return (place) => byName.get(nameOf(place))
}

interface Undoing {
  /** As it stands. */
  readonly data: JsonObject
  /** With the other fields undone. */
  readonly after: JsonObject
  /** Everything the operation wrote into fields. */
  readonly changes: readonly ValueChange[]
}

export interface FillsPlan {
  readonly after: JsonObject
  /** What undoing writes as the engine, for the history. */
  readonly filled: readonly Place[]
  readonly skipped: readonly Skip[]
}

export const placesOf = ({ pairs, criteria }: Fill): readonly ValuePlace[] => [
  ...criteria.map(({ of }) => of.place),
  ...pairs.flatMap(({ parts }) => parts.map(({ place }) => place)),
]

const isAmong =
  (places: readonly ValuePlace[]) =>
  ({ place }: { readonly place: ValuePlace }): boolean =>
    places.some((one) => samePlace(one, place))

export const touchedFills = (
  fills: readonly Fill[],
  changes: readonly ValueChange[],
): readonly Fill[] => fills.filter((fill) => changes.some(isAmong(placesOf(fill))))

/** Those that write one of the places the operation has changed. */
export const writingFills = (
  fills: readonly Fill[],
  changes: readonly ValueChange[],
): readonly Fill[] => fills.filter((fill) => changes.some(isInPair([fill])))

/** Whether the place is written by one of the rules: then it is not undone by itself (plan-fields.ts). */
export const isInPair = (fills: readonly Fill[]): ((change: ValueChange) => boolean) =>
  isAmong(fills.flatMap(({ pairs }) => pairs.flatMap(({ parts }) => parts.map((p) => p.place))))

/** What becomes of a pair; null: it stays. */
type Result = PairValues | null

function planPair(
  { fill, pair, given }: { fill: Fill; pair: FillPair; given: () => Given },
  { operation, pastOf, leftOf }: FillsAsked,
  {
    data,
    after,
    first,
    changeAt,
  }: Omit<Undoing, 'changes'> & {
    readonly changeAt: ChangeAt
    /** The first change of the operation in the record. */
    readonly first: number
  },
): { readonly now: PairValues; readonly next: Result; readonly before: PairValues | null } {
  const left = (place: ValuePlace): JsonValue | null => {
    const change = changeAt(place)
    if (change !== undefined) return change.now
    const since = leftOf(place)
    return since === undefined ? valueAt(data, place) : since
  }
  const beforeAt = (place: ValuePlace): JsonValue | null => {
    const change = changeAt(place)
    return change === undefined ? left(place) : change.old
  }
  const places = pair.parts.map(({ place }) => place)
  const [{ place: valuePlace }] = pair.parts
  const criteria = fill.criteria.map(({ of }) => of.place)
  const past = pastOf(valuePlace)
  const ownerAt = (values: PairValues, limit?: number): Owner =>
    ownerOf(pair, values) ?? writerOfDefault(past, values[0] ?? null, limit)

  const now = pairValues(pair, data)
  const owner = ownerAt(now)
  const wrote = places.some((place) => changeAt(place) !== undefined)
  const old = places.map(beforeAt)
  const byPerson = changeAt(valuePlace)?.byEngine === false
  const comesBack = criteria.some((place) => !same(valueAt(after, place), valueAt(data, place)))
  const inPlace = criteria.every((place) => same(valueAt(after, place), beforeAt(place)))
  const isWhole =
    samePair(now, places.map(left)) &&
    pair.parts.every(({ field }, i) => fits(field, old[i] ?? null)) &&
    (owner !== 'person' ||
      standsSince(past, now[0] ?? null, {
        ...{ operation, first, wrote: changeAt(valuePlace) !== undefined },
      }))
  /**
   * By the rules of today; an item out of use is left alone, and so is what stands when the field does not take what
   * the rules give: the old value would come back beside criteria it is not of.
   */
  const again = (values: PairValues, whose: Owner): Result => {
    const gives = pair.active ? given() : 'misfit'
    return gives === 'misfit' ? null : filledPair(pair, values, whose, gives)
  }
  const back = (): Result => {
    const [values, whose] = wrote ? [old, ownerAt(old, first)] : [now, owner]
    return inPlace || whose === 'person' ? values : again(values, whose)
  }
  const next = (): Result => {
    if (comesBack) return isWhole ? back() : owner === 'person' ? null : again(now, owner)
    if (byPerson) return isWhole ? back() : null
    // the rules were applied to a record that stood: the criteria are not of this operation
    const isApplied = wrote && !criteria.some((place) => changeAt(place) !== undefined)
    return isApplied && isWhole && inPlace ? old : null
  }
  return { now, next: next(), before: wrote ? old : null }
}

/** The pairs of all rules the operation has touched, once the other fields have their old values. */
export function planFills(asked: FillsAsked, undoing: Undoing): FillsPlan {
  const { data, changes, after } = undoing
  const changeAt = changesByPlace(changes)
  const as = { data, after, changeAt, first: Math.min(...changes.map(({ seq }) => seq)) }
  const filled: Place[] = []
  const skipped: Skip[] = []
  const values: (readonly [ValuePlace, JsonValue | null])[] = []
  const itemOf = (place: ValuePlace): string | null =>
    place.at === 'group' ? place.groupItem : null
  for (const fill of asked.fills) {
    let gives: readonly Given[] | null = null
    const givesAll = (): readonly Given[] => (gives ??= asked.give(fill, after))
    fill.pairs.forEach((pair, n) => {
      const given = (): Given => givesAll()[n] ?? 'none'
      const { now, next, before } = planPair({ fill, pair, given }, asked, as)
      pair.parts.forEach(({ place, field: { path } }, i) => {
        const value = (next ?? now)[i] ?? null
        if (same(value, now[i] ?? null)) return
        values.push([place, value])
        const change = changeAt(place)
        const item = itemOf(place)
        // the mark is that of the change that is undone: whoever undoes this again needs the same right
        if (change?.byEngine !== false) filled.push({ path, ...(item === null ? {} : { item }) })
      })
      if (before === null || samePair(next ?? now, before)) return
      // both halves stay together, and are told as one: by the one the operation has changed
      const told = pair.parts.find(({ place }) => changeAt(place) !== undefined)
      const isFitting = pair.parts.every(({ field }, i) => fits(field, before[i] ?? null))
      if (told !== undefined)
        skipped.push(skip(isFitting ? 'changed' : 'invalid', told.field.path, itemOf(told.place)))
    })
  }
  return { after: withValues(after, values), filled, skipped }
}
