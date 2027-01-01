/**
 * Texts that do not fit their fields, when an operation is undone (decision 0034 §4a). No value comes back to a place
 * where a text stands by now, and no text to one where a value does: that is asked once the links are planned. A text
 * and the value that took its place go together or not at all: where that value was emptied since, no text comes back.
 */
import type { JsonObject } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import { isTextChange, rolePathOf } from '../model/change-path.ts'
import type { TextChange } from '../model/change-path.ts'
import { fieldAtPlace } from '../model/place-field.ts'
import { hasTextAt, isTaken } from '../model/text-plan.ts'
import type { HoldsLink } from '../model/text-plan.ts'
import {
  isOpenList,
  keyOfPlace,
  placeOfText,
  textKeyOf,
  textsOf,
  withTexts,
} from '../model/texts.ts'
import type { RecordField, RecordModel } from '../model/types.ts'
import { isUnderText } from '../write/fill-turns.ts'
import type { StandingLink } from '../write/standing.ts'
import type { Change } from './changes.ts'
import type { IsNeeded } from './plan-fields.ts'
import type { FillsAsked } from './plan-fills.ts'
import { skip } from './skipped.ts'
import type { Skip } from './skipped.ts'

const isOfText = (change: Change): change is Change<TextChange> => isTextChange(change.place)
const keyOf = ({ place }: Change<TextChange>): string => keyOfPlace(placeOfText(place))
const itemOf = ({ place }: Change): string | null => ('groupItem' in place ? place.groupItem : null)

/** Where the value or the link stands, or stood, as `$text` calls the place; null: there is none. */
function keyOfValue(model: RecordModel, { place }: Change, value: Change['old']): string | null {
  if (value === null) return null
  if (place.at === 'field') return place.field
  if (place.at === 'group') return `${place.groupItem}.${place.part}`
  if (place.at !== 'link') return null
  const field = model.fields.get(place.field)
  const position = isObject(value) ? value['position'] : undefined
  return field?.type === 'link' && field.slots
    ? `${place.field}[${typeof position === 'number' ? String(position) : ''}]`
    : place.field
}

export interface TextsUndone {
  /** The other changes, without those whose place a text has taken. */
  readonly changes: readonly Change[]
  readonly fills: FillsAsked | null
  readonly skipped: readonly Skip[]
  /** A required field is not empty when its text comes back. */
  readonly unlessText: (needs: IsNeeded) => IsNeeded
  /** `data` with the texts as they will be; `after` and `holdsLink`: the record once the rest is undone. */
  readonly settle: (
    after: JsonObject,
    holdsLink: HoldsLink,
    needs: IsNeeded,
  ) => { readonly after: JsonObject; readonly skipped: readonly Skip[] }
}

/** The record before anything is undone, and all the operation wrote into it, also what is not undone. */
export interface StandingNow {
  readonly data: JsonObject
  readonly holdsLink: HoldsLink
  /** Every live link. */
  readonly links: readonly Pick<StandingLink, 'id' | 'field'>[]
  readonly asked: readonly Change[]
}

export function planTexts(
  model: RecordModel,
  { data, holdsLink: holdsNow, links, asked }: StandingNow,
  all: readonly Change[],
  fills: FillsAsked | null,
): TextsUndone {
  const standing = textsOf(data)
  const texts = all.filter(isOfText)
  const isOwn = new Set(
    asked.flatMap(({ place, now }) => (place.at === 'link' && now !== null ? [place.linkId] : [])),
  )
  const going = new Set(
    texts.filter((one) => one.old === null && standing[keyOf(one)] === one.now).map(keyOf),
  )
  const staying = Object.fromEntries(Object.entries(standing).filter(([key]) => !going.has(key)))
  const under = withTexts({}, staying)
  const ruled = (fills?.fills ?? []).flatMap(({ pairs }) =>
    pairs.filter((pair) => isUnderText(pair, under)),
  )
  const inPair = new Set(
    ruled.flatMap(({ parts }) =>
      parts.map(({ place }) =>
        place.at === 'group' ? `${place.groupItem}.${place.part}` : place.field,
      ),
    ),
  )
  /**
   * Lists of links where a text was, and where somebody has linked another record since: the text cannot come back beside
   * that one, so the links that took its place stay, or nothing would be left of what it said.
   */
  const shared = new Set(
    texts
      .filter((one) => one.old !== null && isOpenList(model.fields.get(keyOf(one))))
      .map(keyOf)
      .filter((key) => links.some(({ id, field }) => field === key && !isOwn.has(id))),
  )
  const isBlocked = (change: Change): boolean => {
    if (change.place.at === 'link' && shared.has(change.place.field)) return true
    const key = keyOfValue(model, change, change.old)
    return key !== null && (Object.hasOwn(staying, key) || inPair.has(key))
  }
  const others = all.filter((change) => !isOfText(change))
  const coming = Object.fromEntries(
    texts.flatMap((one) =>
      typeof one.old === 'string' && textKeyOf(model, placeOfText(one.place)) !== null
        ? [[keyOf(one), one.old]]
        : [],
    ),
  )
  const beside = new Set(others.map((change) => keyOfValue(model, change, change.old)))
  /** Places the operation put a value into and where none is any more: whoever emptied them took that back. */
  const emptied = new Set(
    asked
      .filter((change) => !isOfText(change))
      .map((change) => keyOfValue(model, change, change.now))
      .filter((key) => key !== null && !isTaken(model, data, holdsNow, key)),
  )
  return {
    changes: others.filter((change) => !isBlocked(change)),
    fills:
      fills === null || ruled.length === 0
        ? fills
        : {
            ...fills,
            fills: fills.fills.map((fill) => ({
              ...fill,
              pairs: fill.pairs.filter((pair) => !ruled.includes(pair)),
            })),
          },
    skipped: others.filter(isBlocked).map((change) => skip('changed', change.path, itemOf(change))),
    unlessText:
      (needs) =>
      (field: RecordField, item = null) =>
        needs(field, item) && !hasTextAt(coming, { path: field.path, item }),
    settle: (after, holdsLink, needs) => {
      const next = new Map(Object.entries(standing))
      const skipped: Skip[] = []
      for (const change of texts) {
        const [key, path, item] = [keyOf(change), rolePathOf(change), itemOf(change)]
        const field = fieldAtPlace(model, change.place)
        const isTakenNow = isTaken(model, after, holdsLink, key)
        if (field === undefined) skipped.push({ code: 'field_gone', place: null })
        else if ((standing[key] ?? null) !== change.now) skipped.push(skip('changed', path, item))
        else if (typeof change.old === 'string') {
          if (!Object.hasOwn(coming, key)) skipped.push(skip('invalid', path, item))
          else if (isTakenNow || emptied.has(key)) skipped.push(skip('changed', path, item))
          else next.set(key, change.old)
        } else if (isTakenNow) next.delete(key)
        // the value it took the place of stays away, and why was said there
        else if (beside.has(key)) continue
        else if (needs(field, item)) skipped.push(skip('invalid', path, item))
        else next.delete(key)
      }
      return { skipped, after: withTexts(after, Object.fromEntries(next)) }
    },
  }
}
