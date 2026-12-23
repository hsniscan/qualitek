/**
 * What a request does to the links of a field (decision 0019 §2, "Bağ", "Sıralı yer"). Read strictly: a key too many is
 * an error, never left out. Checked here is the request itself; what depends on the links that are there (hidden ones
 * count towards `max`, one may stand there already) is asked by the writer under the lock.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import type { Ask } from './asks.ts'
import { errorAt } from './errors.ts'
import type { FieldCode, FieldError, Place } from './errors.ts'
import { rowId } from './ids.ts'
import { LIMITS } from './limits.ts'
import { readParts } from './parts.ts'
import type { Missing, Parts } from './parts.ts'
import type { LinkField } from './types.ts'

/** A record to link to, with the extra fields the request writes on the link. */
export interface LinkEntry {
  readonly target: string
  readonly through: Readonly<Record<string, JsonValue | null>>
  /** Defaults, for a link that turns out to be new. */
  readonly filled: JsonObject
  /** What is wrong when it turns out to be new: required extra fields without a value. */
  readonly missing: readonly FieldError[]
}

export interface LinkUpdate {
  readonly link: string
  readonly position: number | null
  readonly through: Readonly<Record<string, JsonValue | null>>
}

export type LinkChange =
  /** The only link of a field that is not `many`; null: none. */
  | { readonly form: 'one'; readonly to: LinkEntry | null }
  /** The links the person sees become these, in this order. */
  | { readonly form: 'replace'; readonly to: readonly LinkEntry[] }
  | {
      readonly form: 'edit'
      readonly add: readonly (LinkEntry & { readonly position: number | null })[]
      readonly remove: readonly string[]
      readonly update: readonly LinkUpdate[]
    }
  /** Numbered places; one that is not named stays as it is. */
  | {
      readonly form: 'slots'
      readonly set: readonly { readonly slot: number; readonly to: LinkEntry | null }[]
    }

export interface LinkNow {
  readonly target: string
  /** Its extra fields as they are stored. */
  readonly through: JsonObject
}
/** The links of a field by their id, in their order. */
export type LinksNow = ReadonlyMap<string, LinkNow>

export interface LinkRequest {
  readonly field: LinkField
  /** The record that is written: it cannot link to itself. */
  readonly self: string
  readonly sees: (path: string) => boolean
  /** The links the person sees; null: the record is new. */
  readonly now: LinksNow | null
  /** Which of the fields without a value are asked for on this record. */
  readonly required: (missing: readonly Missing[]) => readonly FieldError[]
}

export interface CheckedLinks {
  readonly errors: readonly FieldError[]
  readonly asks: readonly Ask[]
  /** Null when there are errors. */
  readonly change: LinkChange | null
}

type Json = Readonly<Record<string, unknown>>
/** What is read, or the errors in it. */
type Read<T> = { readonly value: T; readonly asks: readonly Ask[] } | readonly FieldError[]

const isErrors = (read: Read<unknown>): read is readonly FieldError[] => Array.isArray(read)
const hasOnly = (raw: unknown, ...allowed: string[]): raw is Json =>
  isObject(raw) && Object.keys(raw).every((key) => allowed.includes(key))

/** Which link of the request: a new one by its number in its list, one that is there by its id. */
type Which = number | string | undefined

const whichOf = (which: Which): Omit<Place, 'path'> =>
  which === undefined ? {} : typeof which === 'number' ? { index: which } : { item: which }

const placeOf = ({ path }: LinkField, which: Which): Place => ({ path, ...whichOf(which) })

const linkError = ({ field }: LinkRequest, code: FieldCode, which?: Which): FieldError =>
  errorAt(placeOf(field, which), code)

interface Before {
  /** The extra fields of the link; null: it is new, or may be. */
  readonly now: JsonObject | null
  /** Those of the link it may turn out to be. */
  readonly standing?: JsonObject
}

function readThrough(
  { field, sees }: LinkRequest,
  raw: unknown,
  { now, standing }: Before,
  which: Which,
): Parts | null {
  if (raw !== undefined && !isObject(raw)) return null
  const place = { fields: field.through, prefix: `${field.path}.`, at: whichOf(which), sees }
  const parts = readParts(place, raw ?? {}, now, standing)
  // an extra field nobody knows is part of the form of the link, one the person does not see is not told apart
  const errors = parts.errors.map((e) =>
    e.code === 'unknown_field' ? errorAt(placeOf(field, which), 'link_malformed') : e,
  )
  return { ...parts, errors }
}

/**
 * `isNew`: the link is surely new, so what a new one needs is asked at once. If not it may be the `nth` link to this
 * record (from 0), and what stands on that one may stay there.
 */
function readEntry(
  request: LinkRequest,
  raw: Json,
  isNew: boolean,
  index?: number,
  nth = 0,
): Read<LinkEntry> {
  const target = rowId(raw['id'])
  const there = [...(request.now?.values() ?? [])].filter((link) => link.target === target)
  const standing = (isNew ? undefined : there[nth]?.through) ?? {}
  const parts = readThrough(request, raw['through'], { now: null, standing }, index)
  if (target === null || parts === null) return [linkError(request, 'link_malformed', index)]
  if (target === request.self) return [linkError(request, 'link_not_found', index)]
  const missing = request.required(parts.missing)
  const errors = isNew ? [...parts.errors, ...missing] : parts.errors
  if (errors.length > 0) return errors
  const ask: Ask = {
    of: 'link',
    type: request.field.to,
    id: target,
    place: placeOf(request.field, index),
  }
  const { written, filled } = parts
  const value = { target, through: written, filled, missing: isNew ? [] : missing }
  return { value, asks: [ask, ...parts.asks] }
}

/** Reads each item; all of them, or the errors of all of them. */
function each<T, R>(items: readonly T[], read: (item: T, index: number) => Read<R>): Read<R[]> {
  const all = items.map(read)
  const errors = all.flatMap((one) => (isErrors(one) ? one : []))
  if (errors.length > 0) return errors
  const good = all.flatMap((one) => (isErrors(one) ? [] : [one]))
  return { value: good.map(({ value }) => value), asks: good.flatMap(({ asks }) => asks) }
}

/** The places of a list at which a value stands for the second time. */
const repeated = (values: readonly unknown[]): readonly number[] =>
  values.flatMap((value, i) => (values.indexOf(value) < i ? [i] : []))

/** A record is linked once, unless each link says something of its own or has a place of its own. */
const mayRepeat = ({ through, slots }: LinkField): boolean => through.size > 0 || slots

function readEntries(
  request: LinkRequest,
  raw: readonly unknown[],
  isNew: boolean,
): Read<LinkEntry[]> {
  const { field } = request
  const ids = raw.map((one) => (isObject(one) ? rowId(one['id']) : null))
  const read = each(raw, (one, i) => {
    if (!hasOnly(one, 'id', 'through')) return [linkError(request, 'link_malformed', i)]
    const nth = ids.slice(0, i).filter((id) => id === ids[i]).length
    return readEntry(request, one, isNew, i, nth)
  })
  if (isErrors(read)) return read
  if (field.max !== null && raw.length > field.max) return [linkError(request, 'too_many')]
  const twice = mayRepeat(field) ? [] : repeated(read.value.map(({ target }) => target))
  return twice.length > 0 ? twice.map((i) => linkError(request, 'duplicate', i)) : read
}

function readSlots(request: LinkRequest, raw: readonly unknown[]): Read<LinkChange> {
  const { field, now } = request
  const read = each(raw, (one, i): Read<{ slot: number; to: LinkEntry | null }> => {
    if (!hasOnly(one, 'slot', 'id', 'through') || !Number.isInteger(one['slot']))
      return [linkError(request, 'link_malformed', i)]
    const slot = one['slot'] as number
    if (slot < 0 || slot >= (field.max ?? 0)) return [linkError(request, 'slot_out_of_range', i)]
    if (one['id'] === null)
      return Object.hasOwn(one, 'through')
        ? [linkError(request, 'link_malformed', i)]
        : { value: { slot, to: null }, asks: [] }
    const entry = readEntry(request, one, now === null, i)
    return isErrors(entry) ? entry : { value: { slot, to: entry.value }, asks: entry.asks }
  })
  if (isErrors(read)) return read
  const twice = repeated(read.value.map(({ slot }) => slot))
  if (twice.length > 0) return twice.map((i) => linkError(request, 'duplicate', i))
  return { value: { form: 'slots', set: read.value }, asks: read.asks }
}

/** Undefined: it is not a place. */
function positionOf(raw: Json): number | null | undefined {
  const position = raw['position'] ?? null
  if (position === null) return null
  const fits = typeof position === 'number' && position >= 0 && position <= LIMITS.position
  return fits && Number.isInteger(position) ? position : undefined
}

function readUpdate(request: LinkRequest, raw: unknown): Read<LinkUpdate> {
  const wrong = [linkError(request, 'link_malformed')]
  if (!hasOnly(raw, 'link', 'position', 'through')) return wrong
  const [link, position] = [rowId(raw['link']), positionOf(raw)]
  if (link === null || position === undefined) return wrong
  const now = request.now?.get(link)
  if (now === undefined) return [linkError(request, 'link_not_found', link)]
  const parts = readThrough(request, raw['through'], { now: now.through }, link)
  if (parts === null) return wrong
  const errors = [...parts.errors, ...request.required(parts.missing)]
  if (errors.length > 0) return errors
  return { value: { link, position, through: parts.written }, asks: parts.asks }
}

function readRemoved(request: LinkRequest, raw: unknown): Read<string> {
  const link = rowId(raw)
  if (link === null) return [linkError(request, 'link_malformed')]
  const there = request.now?.has(link) === true
  return there ? { value: link, asks: [] } : [linkError(request, 'link_not_found', link)]
}

const withoutPosition = (raw: unknown): unknown =>
  isObject(raw)
    ? Object.fromEntries(Object.entries(raw).filter(([key]) => key !== 'position'))
    : raw

function readEdit(request: LinkRequest, raw: Json): Read<LinkChange> {
  const [add = [], remove = [], update = []] = [raw['add'], raw['remove'], raw['update']]
  if (![add, remove, update].every(Array.isArray)) return [linkError(request, 'link_malformed')]
  const adding = add as readonly unknown[]
  const places = adding.map((one) => (isObject(one) ? positionOf(one) : null))
  const unplaced = places.flatMap((p, i) => (p === undefined ? [i] : []))
  const added = readEntries(request, adding.map(withoutPosition), true)
  const removed = each(remove as readonly unknown[], (one) => readRemoved(request, one))
  const updated = each(update as readonly unknown[], (one) => readUpdate(request, one))
  const errors = [
    ...unplaced.map((i) => linkError(request, 'link_malformed', i)),
    ...[added, removed, updated].flatMap((read) => (isErrors(read) ? read : [])),
  ]
  if (errors.length > 0 || isErrors(added) || isErrors(removed) || isErrors(updated)) return errors
  // one link is named once: taken away and changed at the same time says two things
  const named = [...removed.value, ...updated.value.map(({ link }) => link)]
  if (repeated(named).length > 0) return [linkError(request, 'duplicate')]
  const placed = added.value.map((entry, i) => ({ ...entry, position: places[i] ?? null }))
  return {
    value: { form: 'edit', add: placed, remove: removed.value, update: updated.value },
    asks: [...added.asks, ...updated.asks],
  }
}

/** How many links a request names; the length of anything that is no list counts as none. */
const countOf = (raw: Json): number =>
  Object.values(raw).reduce<number>((n, list) => n + (Array.isArray(list) ? list.length : 0), 0)

function readForm(request: LinkRequest, raw: unknown): Read<LinkChange> {
  const { field, now } = request
  const wrong = [linkError(request, 'link_malformed')]
  if (!field.many) {
    if (raw === null) return { value: { form: 'one', to: null }, asks: [] }
    if (!hasOnly(raw, 'id', 'through')) return wrong
    const entry = readEntry(request, raw, now === null)
    return isErrors(entry) ? entry : { value: { form: 'one', to: entry.value }, asks: entry.asks }
  }
  if (!isObject(raw) || Object.keys(raw).length === 0) return wrong
  if (countOf(raw) > LIMITS.links) return [linkError(request, 'too_many')]
  if (field.slots) {
    const set = hasOnly(raw, 'set') ? raw['set'] : undefined
    return Array.isArray(set) ? readSlots(request, set as readonly unknown[]) : wrong
  }
  if (hasOnly(raw, 'replace')) {
    if (!Array.isArray(raw['replace'])) return wrong
    const read = readEntries(request, raw['replace'] as readonly unknown[], now === null)
    return isErrors(read) ? read : { value: { form: 'replace', to: read.value }, asks: read.asks }
  }
  return hasOnly(raw, 'add', 'remove', 'update') ? readEdit(request, raw) : wrong
}

export function checkLinks(request: LinkRequest, raw: unknown): CheckedLinks {
  const read = readForm(request, raw)
  return isErrors(read)
    ? { errors: read, asks: [], change: null }
    : { errors: [], asks: read.asks, change: read.value }
}

/** Whether the change surely leaves a new record without a link. */
export function linksNothing(change: LinkChange): boolean {
  if (change.form === 'one') return change.to === null
  if (change.form === 'replace') return change.to.length === 0
  if (change.form === 'edit') return change.add.length === 0
  return change.set.every(({ to }) => to === null)
}
