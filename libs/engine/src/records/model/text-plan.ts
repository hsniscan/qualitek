/**
 * The texts of a record beside a write (decision 0034 §4a). One rule holds after every write: where a value stands no
 * text does. Whoever writes a value or empties the place takes its text away; a text of an import never takes the place
 * of a value. Pure.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import { maySayMore } from './cell-parts.ts'
import type { WriteRequest } from './check.ts'
import { errorAt, nameTold } from './errors.ts'
import type { Place, Problem } from './errors.ts'
import { targetsOf } from './links.ts'
import type { LinkChange } from './links.ts'
import { ownField } from './paths.ts'
import { isOpenList, keyOfPlace, textKept, textPlace, textsOf, withTexts } from './texts.ts'
import type { TextPlace } from './texts.ts'
import type { LinkField, RecordModel } from './types.ts'

export type Texts = Readonly<Record<string, string>>

export interface ReadTexts {
  /** As they will be kept, by the path in `$text`. */
  readonly texts: Texts
  /** Their paths in a role's field list, for the rights: whoever may write the field may leave a text in it. */
  readonly paths: readonly (readonly [string, string])[]
  readonly problems: readonly Problem[]
}

/** The texts a row of an import brings. A field that is not seen is answered like one that can hold no text. */
export function readTexts({
  model,
  texts = {},
  sees,
}: Pick<WriteRequest, 'model' | 'texts' | 'sees'>): ReadTexts {
  const problems: Problem[] = []
  const good: (readonly [string, string, string])[] = []
  for (const [path, raw] of Object.entries(texts)) {
    const place = textPlace(model, path)
    const text = textKept(model, path, raw)
    if (place === null || !sees(place.path))
      problems.push(errorAt({ path: nameTold(path) }, 'not_supported'))
    else if (text === null) problems.push(errorAt({ path }, 'too_long'))
    else good.push([path, place.path, text])
  }
  return {
    problems,
    texts: Object.fromEntries(good.map(([key, , text]) => [key, text])),
    paths: good.map(([, path, text]) => [path, text]),
  }
}

const keyOf = ({ path, item = null }: Place | TextPlace): string => keyOfPlace({ path, item })

/** Whether a text stands in the field at the place; in a link with slots, in any of them. */
export function hasTextAt(texts: Texts, place: Place | TextPlace): boolean {
  const key = keyOf(place)
  return Object.keys(texts).some((one) => one === key || one.startsWith(`${key}[`))
}

/** Whether a link stands in the field; `slot`: in that place of it. */
export type HoldsLink = (field: string, slot: number | null) => boolean

/** Of a new record: what it is given is all it has. */
export const linksGiven =
  (links: ReadonlyMap<string, LinkChange>): HoldsLink =>
  (name, slot) => {
    const change = links.get(name)
    switch (change?.form) {
      case undefined:
        return false
      case 'one':
        return change.to !== null
      case 'slots':
        return change.set.some((one) => one.to !== null && (slot === null || one.slot === slot))
      case 'replace':
        return change.to.length > (slot ?? 0)
      case 'edit':
        return change.add.length > 0
    }
  }

/** Whether the request says what stands there, also when that is nothing. */
function namesSlot(change: LinkChange | undefined, slot: number | null): boolean {
  if (change === undefined || change.form === 'edit') return false
  return change.form !== 'slots' || change.set.some((one) => one.slot === slot)
}

/** A text of a list of links that may name several, and the links the request puts in its place. */
export interface TextLeaving {
  readonly field: LinkField
  readonly text: string
  readonly to: readonly string[]
}

/**
 * The texts a request would take away with a link to some of what they name. Not one the person has agreed to let go
 * (`drops`): that is said of the text as it stands, and of no other. A list that is emptied says so itself, unless the
 * request names the text it was said of: then another one, also of one word, stays and is told.
 */
export function textsLeaving(
  model: RecordModel,
  data: JsonObject,
  links: ReadonlyMap<string, LinkChange>,
): readonly TextLeaving[] {
  const texts = textsOf(data)
  return Object.entries(texts).flatMap(([name, text]) => {
    const [field, change] = [model.fields.get(name), links.get(name)]
    if (!isOpenList(field) || change === undefined) return []
    const to = targetsOf(change)
    const agreed = 'drops' in change ? change.drops : undefined
    const isAsked = to.length === 0 ? agreed !== undefined : maySayMore(text)
    return isAsked && agreed !== text ? [{ field, text, to }] : []
  })
}

export interface TextsAsked {
  readonly model: RecordModel
  /** `data` as the write leaves it, still with the texts that stood there. */
  readonly after: JsonObject
  /** The places of plain fields and of groups the request writes or empties. */
  readonly said: readonly Place[]
  readonly links: ReadonlyMap<string, LinkChange>
  readonly holdsLink: HoldsLink
  readonly wanted: Texts
}

const valueIn = (data: JsonObject, key: string): JsonValue | undefined => {
  const [head = '', part] = key.split('.')
  if (part === undefined) return get(data, head)
  // `item.part`: the group is not named; the items of two groups never share a name with a field beside it
  // what begins with `$` is no group: the key of an approval may be called as an item is
  return Object.entries(data)
    .filter(([name]) => !name.startsWith('$'))
    .map(([, group]) => get(get(group, head), part))
    .find((value) => value !== undefined)
}

/** Whether a value stands where the text would. */
export function isTaken(
  model: RecordModel,
  data: JsonObject,
  holdsLink: HoldsLink,
  key: string,
): boolean {
  const found = ownField(model, key)
  if (found?.field.type === 'link') return holdsLink(found.field.path, found.index)
  return (valueIn(data, key) ?? null) !== null
}

export function settleTexts({ model, after, said, links, holdsLink, wanted }: TextsAsked): {
  readonly after: JsonObject
  readonly kept: readonly string[]
} {
  const standing = textsOf(after)
  if (Object.keys(standing).length === 0 && Object.keys(wanted).length === 0)
    return { after, kept: [] }
  const taken = (key: string): boolean => isTaken(model, after, holdsLink, key)
  const named = new Set(said.map(keyOf))
  const isNamed = (key: string): boolean => {
    const found = ownField(model, key)
    return found?.field.type === 'link'
      ? namesSlot(links.get(found.field.path), found.index)
      : named.has(key)
  }
  const stays = Object.entries(standing).filter(([key]) => !taken(key) && !isNamed(key))
  const [kept, comes] = [
    Object.keys(wanted).filter(taken),
    Object.entries(wanted).filter(([key]) => !taken(key)),
  ]
  return { kept, after: withTexts(after, Object.fromEntries([...stays, ...comes])) }
}
