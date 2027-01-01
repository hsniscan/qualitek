/**
 * What a request does to the links of a field (decision 0019 §2, "Bağ", "Sıralı yer"). Read strictly: a key too many is
 * an error, never left out. Checked here is the request itself; what depends on the links that are there is a question.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import { errorAt } from './errors.ts'
import type { FieldCode, Place, Problem } from './errors.ts'
import { rowId } from './ids.ts'
import { LIMITS } from './limits.ts'
import { missingField, readParts } from './parts.ts'
import type { Missing, Parts } from './parts.ts'
import { isPlaceText, isRenamed } from './place-text.ts'
import type { Question } from './questions.ts'
import type { LinkField } from './types.ts'

/** A record to link to, with the extra fields the request writes on the link. */
export interface LinkEntry {
  readonly target: string
  readonly through: Readonly<Record<string, JsonValue | null>>
  /** Defaults, for a link that turns out to be new. */
  readonly filled: JsonObject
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
  | { readonly form: 'replace'; readonly to: readonly LinkEntry[]; readonly drops?: string }
  | {
      readonly form: 'edit'
      /** The text that stands in the list, which the person agreed goes although it names more (textsLeaving). */
      readonly drops?: string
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
  /** record_link.position; of a field with places the number of the place. */
  readonly position: number
  /** Its extra fields as they are stored. */
  readonly through: JsonObject
}
/** The links of a field that the person sees, by their id, in their order. */
export type VisibleLinks = ReadonlyMap<string, LinkNow>

export interface LinkRequest {
  readonly field: LinkField
  /** The record that is written: it cannot link to itself. */
  readonly self: string
  readonly sees: (path: string) => boolean
  /** Null: the record is new. */
  readonly now: VisibleLinks | null
}

/** What is read of a link or a table field. */
export interface CheckedPart<T> {
  readonly problems: readonly Problem[]
  readonly missing: readonly Missing[]
  readonly questions: readonly Question[]
  /** Null when something is wrong. */
  readonly change: T | null
}
export type CheckedLinks = CheckedPart<LinkChange>

type Json = Readonly<Record<string, unknown>>
interface Good<T> {
  readonly value: T
  readonly missing: readonly Missing[]
  readonly questions: readonly Question[]
}
/** What is wrong, and what is missing beside it. */
interface Bad {
  readonly problems: readonly Problem[]
  readonly missing: readonly Missing[]
}
type Read<T> = Good<T> | Bad

const isWrong = (read: Read<unknown>): read is Bad => 'problems' in read
const bad = (...problems: readonly Problem[]): Bad => ({ problems, missing: [] })
const plain = <T>(value: T): Good<T> => ({ value, missing: [], questions: [] })
const mapped = <T, R>(read: Read<T>, change: (value: T) => R): Read<R> =>
  isWrong(read) ? read : { ...read, value: change(read.value) }
const hasOnly = (raw: unknown, ...allowed: string[]): raw is Json =>
  isObject(raw) && Object.keys(raw).every((key) => allowed.includes(key))

/** Which link of the request: a new one by its number in its list, one that is there by its id. */
type Which = number | string | undefined

const whichOf = (which: Which): Omit<Place, 'path'> =>
  which === undefined ? {} : typeof which === 'number' ? { index: which } : { item: which }

const placeOf = ({ path }: LinkField, which: Which): Place => ({ path, ...whichOf(which) })

const linkError = ({ field }: LinkRequest, code: FieldCode, which?: Which): Problem =>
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
  const place = {
    fields: field.through,
    prefix: `${field.path}.`,
    at: whichOf(which),
    sees,
    loads: false,
  }
  const parts = readParts(place, raw ?? {}, now, standing)
  // an extra field nobody knows is part of the form of the link; one the person does not see is not told apart
  const problems = parts.problems.map((e) =>
    e.code === 'unknown_field' ? errorAt(placeOf(field, which), 'link_malformed') : e,
  )
  return { ...parts, problems }
}

interface EntryPlace {
  readonly index?: number
  /** Null: the link is surely new, so what a new one needs is missing at once. */
  readonly there: LinkNow | undefined | null
  readonly slot?: number
}

function readEntry(request: LinkRequest, raw: Json, at: EntryPlace): Read<LinkEntry> {
  const { field, self } = request
  const { index, there, slot = null } = at
  const target = rowId(raw['id'])
  const standing = there?.through ?? {}
  const parts = readThrough(request, raw['through'], { now: null, standing }, index)
  if (target === null || parts === null) return bad(linkError(request, 'link_malformed', index))
  if (target === self) return bad(linkError(request, 'link_not_found', index))
  if (parts.problems.length > 0) return { problems: parts.problems, missing: parts.missing }
  const place = placeOf(field, index)
  const { written, filled, missing } = parts
  const questions: readonly Question[] = [
    { of: 'link', type: field.to, id: target, place, code: 'link_not_found', missing: [] },
    ...parts.questions,
    ...(there !== null && missing.length > 0
      ? [{ of: 'stands', target, slot, place, code: null, missing } as const]
      : []),
  ]
  const value = { target, through: written, filled }
  return { value, missing: there === null ? missing : [], questions }
}

/** Reads each item; all of them, or the errors of all of them. */
function each<T, R>(items: readonly T[], read: (item: T, index: number) => Read<R>): Read<R[]> {
  const all = items.map(read)
  const problems = all.flatMap((one) => (isWrong(one) ? one.problems : []))
  if (problems.length > 0) return { problems, missing: all.flatMap(({ missing }) => missing) }
  const good = all.flatMap((one) => (isWrong(one) ? [] : [one]))
  return {
    value: good.map(({ value }) => value),
    missing: good.flatMap(({ missing }) => missing),
    questions: good.flatMap(({ questions }) => questions),
  }
}

/** The places of a list at which a value stands for the second time. */
const repeated = (values: readonly unknown[]): readonly number[] => {
  const seen = new Set<unknown>()
  return values.flatMap((value, i) => (seen.size === seen.add(value).size ? [i] : []))
}

/** A record is linked once, unless each link says something of its own. */
const mayRepeat = ({ through }: LinkField): boolean => through.size > 0

/** Whether the links that stand leave room for these, and whether one of them is among those. */
function fitQuestions({ field, now }: LinkRequest, brings: number): readonly Question[] {
  if (now === null || brings === 0) return []
  const asked = { place: { path: field.path }, missing: [] }
  return [
    ...(field.max === null
      ? []
      : [{ of: 'max', max: field.max, code: 'too_many', ...asked } as const]),
    ...(mayRepeat(field) ? [] : [{ of: 'once', code: 'duplicate', ...asked } as const]),
  ]
}

function readEntries(
  request: LinkRequest,
  raw: readonly unknown[],
  isNew: boolean,
): Read<LinkEntry[]> {
  const { field, now } = request
  const ids = raw.map((one) => (isObject(one) ? rowId(one['id']) : null))
  const visible = Map.groupBy(now?.values() ?? [], ({ target }) => target)
  const met = new Map<string | null, number>()
  const read = each(raw, (one, index) => {
    if (!hasOnly(one, 'id', 'through')) return bad(linkError(request, 'link_malformed', index))
    const target = ids[index] ?? null
    // the n-th link to a record in the request is the n-th one that stands
    const nth = met.get(target) ?? 0
    met.set(target, nth + 1)
    return readEntry(request, one, {
      index,
      there: isNew ? null : visible.get(target ?? '')?.[nth],
    })
  })
  if (isWrong(read)) return read
  if (field.max !== null && raw.length > field.max) return bad(linkError(request, 'too_many'))
  const twice = mayRepeat(field) ? [] : repeated(read.value.map(({ target }) => target))
  if (twice.length > 0) return bad(...twice.map((i) => linkError(request, 'duplicate', i)))
  return { ...read, questions: [...read.questions, ...fitQuestions(request, raw.length)] }
}

function readSlots(request: LinkRequest, raw: readonly unknown[]): Read<LinkChange> {
  const { field, now } = request
  const standing = Map.groupBy(now?.values() ?? [], ({ position }) => position)
  const read = each(raw, (one, i): Read<{ slot: number; to: LinkEntry | null }> => {
    if (!hasOnly(one, 'slot', 'id', 'through', 'name') || !Number.isInteger(one['slot']))
      return bad(linkError(request, 'link_malformed', i))
    // `name`: what the place was called when this was typed; a page from before it was asked for says nothing
    const { name } = one
    if (name !== undefined && !isPlaceText(name))
      return bad(linkError(request, 'link_malformed', i))
    const slot = one['slot'] as number
    if (slot < 0 || slot >= (field.max ?? 0)) return bad(linkError(request, 'slot_out_of_range', i))
    if (name !== undefined && isRenamed(name, field.places[slot] ?? {}))
      return bad(linkError(request, 'place_renamed', i))
    if (one['id'] === null)
      return Object.hasOwn(one, 'through')
        ? bad(linkError(request, 'link_malformed', i))
        : plain({ slot, to: null })
    const target = rowId(one['id'])
    const there = standing.get(slot)?.find((link) => link.target === target)
    const entry = readEntry(request, one, { index: i, there: now === null ? null : there, slot })
    return mapped(entry, (to) => ({ slot, to }))
  })
  if (isWrong(read)) return read
  const twice = repeated(read.value.map(({ slot }) => slot))
  if (twice.length > 0) return bad(...twice.map((i) => linkError(request, 'duplicate', i)))
  return { ...read, value: { form: 'slots', set: read.value } }
}

/** Undefined: it is not a place. */
function positionOf(raw: Json): number | null | undefined {
  const position = raw['position'] ?? null
  if (position === null) return null
  const fits = typeof position === 'number' && position >= 0 && position <= LIMITS.position
  return fits && Number.isInteger(position) ? position : undefined
}

function readUpdate(request: LinkRequest, raw: unknown): Read<LinkUpdate> {
  const wrong = bad(linkError(request, 'link_malformed'))
  if (!hasOnly(raw, 'link', 'position', 'through')) return wrong
  const [link, position] = [rowId(raw['link']), positionOf(raw)]
  if (link === null || position === undefined) return wrong
  const now = request.now?.get(link)
  if (now === undefined) return bad(linkError(request, 'link_not_found', link))
  const parts = readThrough(request, raw['through'], { now: now.through }, link)
  if (parts === null) return wrong
  if (parts.problems.length > 0) return { problems: parts.problems, missing: parts.missing }
  const { written: through, missing, questions } = parts
  return { value: { link, position, through }, missing, questions }
}

function readRemoved(request: LinkRequest, raw: unknown): Read<string> {
  const link = rowId(raw)
  if (link === null) return bad(linkError(request, 'link_malformed'))
  const there = request.now?.has(link) === true
  return there ? plain(link) : bad(linkError(request, 'link_not_found', link))
}

const withoutPosition = (raw: unknown): unknown =>
  isObject(raw)
    ? Object.fromEntries(Object.entries(raw).filter(([key]) => key !== 'position'))
    : raw

function readEdit(request: LinkRequest, raw: Json): Read<LinkChange> {
  const [add = [], remove = [], update = []] = [raw['add'], raw['remove'], raw['update']]
  if (![add, remove, update].every(Array.isArray)) return bad(linkError(request, 'link_malformed'))
  const adding = add as readonly unknown[]
  const places = adding.map((one) => (isObject(one) ? positionOf(one) : null))
  const unplaced = places.flatMap((p, i) => (p === undefined ? [i] : []))
  const added = readEntries(request, adding.map(withoutPosition), true)
  const removed = each(remove as readonly unknown[], (one) => readRemoved(request, one))
  const updated = each(update as readonly unknown[], (one) => readUpdate(request, one))
  const problems = [
    ...unplaced.map((i) => linkError(request, 'link_malformed', i)),
    ...[added, removed, updated].flatMap((read) => (isWrong(read) ? read.problems : [])),
  ]
  if (problems.length > 0 || isWrong(added) || isWrong(removed) || isWrong(updated))
    return { problems, missing: [added, removed, updated].flatMap(({ missing }) => missing) }
  // one link is named once: taken away and changed at the same time says two things
  const named = [...removed.value, ...updated.value.map(({ link }) => link)]
  if (repeated(named).length > 0) return bad(linkError(request, 'duplicate'))
  const placed = added.value.map((entry, i) => ({ ...entry, position: places[i] ?? null }))
  return {
    value: { form: 'edit', add: placed, remove: removed.value, update: updated.value },
    missing: [...added.missing, ...updated.missing],
    questions: [...added.questions, ...updated.questions],
  }
}

/** How many links a request names; the length of anything that is no list counts as none. */
const countOf = (raw: Json): number =>
  Object.values(raw).reduce<number>((n, list) => n + (Array.isArray(list) ? list.length : 0), 0)

function readForm(request: LinkRequest, raw: unknown): Read<LinkChange> {
  const { field, now } = request
  const wrong = bad(linkError(request, 'link_malformed'))
  if (!field.many) {
    if (raw === null) return plain({ form: 'one', to: null })
    if (!hasOnly(raw, 'id', 'through')) return wrong
    const entry = readEntry(request, raw, { there: now === null ? null : undefined })
    return mapped(entry, (to) => ({ form: 'one', to }))
  }
  if (!isObject(raw) || Object.keys(raw).length === 0) return wrong
  if (countOf(raw) > LIMITS.links) return bad(linkError(request, 'too_many'))
  if (field.slots) {
    const set = hasOnly(raw, 'set') ? raw['set'] : undefined
    return Array.isArray(set) ? readSlots(request, set as readonly unknown[]) : wrong
  }
  const { drops } = raw as Json
  if (drops !== undefined && typeof drops !== 'string') return wrong
  const agreed = drops === undefined ? {} : { drops }
  if (hasOnly(raw, 'replace', 'drops')) {
    if (!Array.isArray(raw['replace'])) return wrong
    const read = readEntries(request, raw['replace'] as readonly unknown[], now === null)
    return mapped(read, (to) => ({ form: 'replace', to, ...agreed }))
  }
  if (!hasOnly(raw, 'add', 'remove', 'update', 'drops')) return wrong
  return mapped(readEdit(request, raw), (change) => ({ ...change, ...agreed }))
}

/** Whether the change puts no link on the record. */
function bringsNone(change: LinkChange): boolean {
  if (change.form === 'one') return change.to === null
  if (change.form === 'replace') return change.to.length === 0
  if (change.form === 'edit') return change.add.length === 0
  return change.set.every(({ to }) => to === null)
}

/** Whether a link that stands goes. */
const takesSome = (change: LinkChange): boolean =>
  change.form === 'replace' ||
  (change.form === 'edit' && change.remove.length > 0) ||
  (change.form === 'slots' && change.set.some(({ to }) => to === null))

/** A required field that is left without a link, or may be: hidden links are only known to the writer. */
function emptied({ field, sees, now }: LinkRequest, change: LinkChange): Good<LinkChange> {
  if (!field.required || !bringsNone(change)) return plain(change)
  const missing = [missingField(field, {}, sees)]
  if (now === null || change.form === 'one') return { ...plain(change), missing }
  const place = { path: field.path }
  const questions = takesSome(change) ? [{ of: 'kept', place, code: null, missing } as const] : []
  return { ...plain(change), questions }
}

export function checkLinks(request: LinkRequest, raw: unknown): CheckedLinks {
  const read = readForm(request, raw)
  if (isWrong(read)) return { ...read, questions: [], change: null }
  const left = emptied(request, read.value)
  return {
    problems: [],
    missing: [...read.missing, ...left.missing],
    questions: [...read.questions, ...left.questions],
    change: read.value,
  }
}

/** The records a change puts on the field. */
export function targetsOf(change: LinkChange): readonly string[] {
  if (change.form === 'one') return change.to === null ? [] : [change.to.target]
  if (change.form === 'replace') return change.to.map(({ target }) => target)
  if (change.form === 'edit') return change.add.map(({ target }) => target)
  return change.set.flatMap(({ to }) => (to === null ? [] : [to.target]))
}
