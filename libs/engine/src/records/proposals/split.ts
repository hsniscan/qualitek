/**
 * Which values of a request wait for the yes of the main company (decision 0034 §7), place by place: two items
 * of a group are two places. One rule for the writer and for the comparison of a file, so that a
 * cell is not told to be written and then waits. Pure; no name of a type or of a field stands here.
 */
import type { JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import { canWait, fieldAt } from '../../access/fields.ts'
import { decidedWith, mayReplace, replacersOf } from '../../access/replace.ts'
import type { Access } from '../../access/types.ts'
import { checkUpdate, mayPropose, showsOnRow } from '../../access/write.ts'
import type { WriteTarget } from '../../access/write.ts'
import { ownField } from '../model/paths.ts'
import type { GivenValue } from '../model/settle.ts'
import type { RecordModel } from '../model/types.ts'
import { sameValue } from '../model/values.ts'
import type { PlaceOpen } from './open.ts'

/**
 * `write`: the writer has the word, whether it writes the value or refuses it. `fill`, `replace`: it waits for a yes, in
 * an empty place that others upload, or where the person may not replace what stands. `stands`: others upload it, and
 * they have. `same`: the person may not write it, and it changes nothing.
 */
export type Fate = 'write' | 'fill' | 'replace' | 'stands' | 'same'

export interface FatesAsked {
  readonly type: string
  readonly target: WriteTarget<'update'>
  readonly values: readonly GivenValue[]
  /** A file is uploaded: nobody writes what is gathered in any other way. */
  readonly loads: boolean
  /** By place, what waits already on this record, of the same side. */
  readonly open: ReadonlyMap<string, PlaceOpen>
}

const isSame = ({ stands, value }: Pick<GivenValue, 'stands' | 'value'>): boolean =>
  sameValue(stands ?? undefined, value ?? undefined)

/** By `place`. What the person may not see was refused before: only values that were read come here. */
export function fatesOf(
  access: Access,
  { type, target, values, loads, open }: FatesAsked,
): ReadonlyMap<string, Fate> {
  const own = access.compiled.types.get(type)
  const mayWrite = ({ path, value }: GivenValue): boolean =>
    checkUpdate(access, type, target, { [path]: value }, { loads }).ok
  const fateOf = (one: GivenValue): Fate => {
    const { path, stands } = one
    if (!canWait(own, path)) return 'write'
    const isLoaded = loads && fieldAt(own, path)?.loaded !== undefined
    if (!isLoaded && replacersOf(access.compiled, type, path).length === 0) return 'write'
    if (mayWrite(one))
      return stands === null || isSame(one) || mayReplace(access, type, path) ? 'write' : 'replace'
    if (!isLoaded || !mayPropose(access, type, target, path)) return 'write'
    if (isSame(one)) return 'same'
    return stands === null ? 'fill' : 'stands'
  }
  const fates = new Map(values.map((one) => [one.place, fateOf(one)] as const))
  // what waits at a field the person is not shown is a colleague's: it is not for them to learn of it
  const waits = (path: string): boolean =>
    fates.get(path) === 'replace' || (open.has(path) && showsOnRow(access, type, target, path))
  // one of a group is not written while another of it waits: half of an old result would stand beside half of a new one
  const withOthers = values.filter((one) => {
    const { path, place } = one
    const group = decidedWith(access.compiled, type, path)
    if (group.length < 2 || fates.get(place) !== 'write' || isSame(one)) return false
    return group.some(waits) && !mayReplace(access, type, path) && mayWrite(one)
  })
  return new Map([...fates, ...withOthers.map(({ place }) => [place, 'replace'] as const)])
}

/** A value that waits. `before`: what stands there as it is asked for. */
export interface AskedValue {
  readonly path: string
  readonly before: JsonValue | null
  readonly value: JsonValue | null
}
/**
 * Why a value of the request is neither written nor asked for: another one stands there, which is not for the person to
 * replace; it is a text the field cannot hold; or the record is only opened, and there is none to ask about yet.
 */
export type WhyLeft = 'stands' | 'text' | 'new'
export interface LeftValue {
  readonly path: string
  readonly why: WhyLeft
}

/** The plain values of a request without those at these places (`item.field`, or the field itself). */
function without(model: RecordModel, raw: unknown, places: ReadonlySet<string>): unknown {
  if (!isObject(raw)) return raw
  const kept = Object.entries(raw).flatMap(([name, value]): (readonly [string, JsonValue])[] => {
    if (model.fields.get(name)?.type !== 'group' || !isObject(value))
      return places.has(name) ? [] : [[name, value] as const]
    const items = Object.entries(value).flatMap(
      ([item, parts]): (readonly [string, JsonValue])[] => {
        if (!isObject(parts)) return [[item, parts] as const]
        const rest = Object.entries(parts).filter(([part]) => !places.has(`${item}.${part}`))
        // one that is left with nothing in it is not named at all
        return rest.length === 0 && Object.keys(parts).length > 0
          ? []
          : [[item, Object.fromEntries(rest)] as const]
      },
    )
    return items.length === 0 && Object.keys(value).length > 0
      ? []
      : [[name, Object.fromEntries(items)] as const]
  })
  return Object.fromEntries(kept)
}

/** What is left of a request once what waits, and what is only told, is out of it. */
export interface Split {
  readonly asks: readonly AskedValue[]
  readonly left: readonly LeftValue[]
  readonly raw: unknown
  readonly texts: Readonly<Record<string, string>>
}

type Texts = Readonly<Record<string, string>>
interface Sent {
  readonly raw: unknown
  readonly texts: Texts
}

/** The texts at places the person could only ask for: a text is no value, and nobody is asked about it. */
const textsOnlyAsked = (
  model: RecordModel,
  texts: Texts,
  isOnlyAsked: (path: string) => boolean,
): readonly string[] =>
  Object.keys(texts).filter((place) => {
    const path = ownField(model, place)?.field.path
    return path !== undefined && isOnlyAsked(path)
  })

/** Null: there is nothing to take out of it, and it is written or refused as it is. */
export function splitChange(
  access: Access,
  model: RecordModel,
  { raw, texts }: Sent,
  asked: Omit<FatesAsked, 'type'>,
): Split | null {
  const { values, target, loads } = asked
  const type = model.id
  const fates = fatesOf(access, { ...asked, type })
  const fated = (...all: readonly Fate[]): readonly GivenValue[] =>
    values.filter(({ place }) => all.includes(fates.get(place) ?? 'write'))
  const onlyTexts = loads
    ? textsOnlyAsked(
        model,
        texts,
        (path) =>
          !checkUpdate(access, type, target, { [path]: '' }, { loads }).ok &&
          mayPropose(access, type, target, path),
      )
    : []
  const taken = fated('fill', 'replace', 'stands', 'same')
  if (taken.length === 0 && onlyTexts.length === 0) return null
  return {
    asks: fated('fill', 'replace').map(({ place, stands, value }) => ({
      ...{ path: place, before: stands, value },
    })),
    left: [
      ...fated('stands').map(({ place }) => ({ path: place, why: 'stands' as const })),
      ...onlyTexts.map((path) => ({ path, why: 'text' as const })),
    ],
    raw: without(model, raw, new Set(taken.map(({ place }) => place))),
    texts: withoutTexts(texts, onlyTexts),
  }
}

const withoutTexts = (texts: Texts, places: readonly string[]): Texts =>
  Object.fromEntries(Object.entries(texts).filter(([place]) => !places.includes(place)))

/** Whether whoever opens records of the type could only ask for the field, and not upload it. */
export function onlyAsksOnNew(access: Access, type: string, path: string): boolean {
  const permits = access.record(type, 'create')?.permits ?? []
  return (
    permits.some(({ proposable }) => proposable.has(path)) &&
    !permits.some(({ writable, loadable }) => writable.has(path) || loadable.has(path))
  )
}

/** As `splitChange`, of a record that is opened: such values are left out and told. */
export function splitNew(
  access: Access,
  model: RecordModel,
  { raw, texts }: Sent,
  values: readonly Pick<GivenValue, 'path' | 'place'>[],
): Split | null {
  const isOnlyAsked = (path: string): boolean => onlyAsksOnNew(access, model.id, path)
  const places = values.filter(({ path }) => isOnlyAsked(path)).map(({ place }) => place)
  const onlyTexts = textsOnlyAsked(model, texts, isOnlyAsked)
  if (places.length === 0 && onlyTexts.length === 0) return null
  return {
    asks: [],
    left: [...places, ...onlyTexts].map((path) => ({ path, why: 'new' as const })),
    raw: without(model, raw, new Set(places)),
    texts: withoutTexts(texts, onlyTexts),
  }
}
