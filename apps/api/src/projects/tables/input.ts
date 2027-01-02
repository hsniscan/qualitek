// The bodies of what changes a table, and what the pages ask (decision 0031). An intent and no more: an
// id for the field or the arrangement, a place in the definition or a part of a definition is an unknown key, and that is refused.
// The column itself is checked by the engine (parseNewColumn), after the limit of the person.
import type { JsonValue } from '@qualitek/definition'
import {
  CARD_LIMITS,
  MAX_ADDED,
  MAX_LISTED,
  OUTSIDE_GROUPS,
  type EditOptions,
  type EditPlaces,
  type OpenColumn,
  type OutsideGroup,
} from '@qualitek/engine'
import { typeParams, type OneType } from '../../records/record-params.ts'
import { parseId } from '../ids.ts'
import type { Validated } from '../project-route.ts'
import type { RawParams } from '../route-params.ts'
import { viewParams } from '../views/routes.ts'

/** For whom the page asks (decision 0024 §4): another tab may have signed in as somebody else. */
export interface Asking {
  readonly person: string
}
export interface DesignParams extends Asking {
  readonly viewId: string
}

export interface AddInput extends Asking {
  /** Made by the page; becomes the patch's id. A repeated request has the same one. */
  readonly id: string
  /** The version the page showed. */
  readonly baseVersionId: string
  /** Not checked yet. */
  readonly column: JsonValue
  /**
   * The roles outside the house that get it too, by their ids, whatever the order they were sent in: the same choice
   * is the same request. Which of them this person can open it to, the engine asks (planAddColumn).
   */
  readonly open: readonly OpenColumn[]
  /** False: only say what it would do. */
  readonly confirmed: boolean
}

export interface RenameInput extends Asking {
  readonly id: string
  readonly baseVersionId: string
  /** The column, as the table names it. */
  readonly field: string
  /** Not checked yet. */
  readonly label: JsonValue
  readonly confirmed: boolean
}

/** A column that is to be taken away. */
export interface ArchiveInput extends Asking {
  readonly id: string
  readonly baseVersionId: string
  readonly field: string
  readonly confirmed: boolean
}
export interface RestoreInput extends ArchiveInput {
  /** Another name, where its own is in use by now; not checked yet. */
  readonly label?: JsonValue
}

/** Several columns, of the list a file is uploaded with (decision 0036 §4). */
export interface AddManyInput extends Asking {
  readonly id: string
  readonly baseVersionId: string
  /** In the order of the file; not checked yet. */
  readonly columns: JsonValue
  /** The groups of companies outside that see them, in the order of OUTSIDE_GROUPS. Which roles these are the engine says. */
  readonly open: readonly OutsideGroup[]
  readonly confirmed: boolean
}
/** Columns that were left empty and shall go; what is filled by now stays. */
export interface ArchiveManyInput extends Asking {
  readonly id: string
  readonly baseVersionId: string
  readonly fields: readonly string[]
}

/** Which columns there are, and which of them can be moved or hidden, the engine asks (planArrange). */
export interface LayoutInput extends Asking {
  readonly id: string
  readonly baseVersionId: string
  /** The paths of all columns that can be moved. */
  readonly order: readonly string[]
  /** Those of them that start hidden. */
  readonly hidden: readonly string[]
  /** Which of them the person took hold of: for the words of the summary, never kept. */
  readonly taken: readonly string[]
  readonly confirmed: boolean
}

/**
 * What is done with the options of the list the column shows. The list is not named: which one it is the definition
 * says, and no id is taken for an option that is added.
 */
export interface OptionsInput extends Asking, Omit<EditOptions, 'view'> {
  readonly id: string
  readonly baseVersionId: string
  readonly confirmed: boolean
}

/**
 * What is done with the places of a link: of those that are there only what is called otherwise, by their numbers, so
 * that nobody sends a whole list in which they have moved.
 */
export interface PlacesInput extends Asking, Omit<EditPlaces, 'view'> {
  readonly id: string
  readonly baseVersionId: string
  readonly confirmed: boolean
}

/** A box of the card; what else is wrong with it than its shape the engine says (planArrangeCard). */
interface CardBoxInput {
  /** Null: a new one. */
  readonly id: string | null
  readonly label?: string
  /** Only written where it is closed: left out and false are the same request. */
  readonly off?: true
  readonly fields: readonly string[]
}
interface CardTabInput {
  readonly id: string | null
  readonly label?: string
  readonly boxes: readonly CardBoxInput[]
}
/** The whole card of a type as it shall be. */
export interface CardLayoutInput extends Asking {
  readonly id: string
  readonly baseVersionId: string
  readonly tabs: readonly CardTabInput[]
  readonly hidden: readonly string[]
  readonly confirmed: boolean
}
export type CardDesignParams = OneType & Asking

/** A group of the records of the table; which there are the definition says. */
export interface GroupParams {
  readonly viewId: string
  readonly group: string
}

export interface ColumnParams extends DesignParams {
  readonly field: string
  readonly baseVersionId: string
}

export interface TableRevertInput extends Asking {
  readonly id: string
  /** The change that is taken back. */
  readonly patchId: string
}

const invalid = (field: string): Validated<never> => ({
  ok: false,
  fields: [{ field, rule: 'invalid' }],
})
/** What the key is called is not repeated: it may be anything. */
const isStrange = (others: object): boolean => Object.keys(others).length > 0

function askedBy<T>({ query }: RawParams, what: T): Validated<T & Asking> {
  const { person: [sent, ...again] = [], ...others } = query
  const person = parseId(sent)
  if (person === null || again.length > 0) return invalid('person')
  return isStrange(others) ? invalid('?') : { ok: true, value: { ...what, person } }
}

/** `?person=<id>`, once, and nothing else: a GET has no body to say it in. */
export function designParams(raw: RawParams): Validated<DesignParams> {
  const table = viewParams(raw)
  return table.ok ? askedBy(raw, table.value) : table
}

/** The same of a card. */
export function cardDesignParams(raw: RawParams): Validated<CardDesignParams> {
  const type = typeParams(raw)
  return type.ok ? askedBy(raw, type.value) : type
}

/** `?person=<id>&baseVersionId=<id>`, each once: whose column it is, and of which definition the page speaks. */
export function columnParams(raw: RawParams): Validated<ColumnParams> {
  const { baseVersionId: [sent, ...again] = [], ...query } = raw.query
  const design = designParams({ ...raw, query })
  if (!design.ok) return design
  const baseVersionId = parseId(sent)
  if (baseVersionId === null || again.length > 0) return invalid('baseVersionId')
  // Which columns there are the definition says; a name that is none is refused as one of another table.
  return { ok: true, value: { ...design.value, field: raw.path['field'] ?? '', baseVersionId } }
}

export function groupParams(raw: RawParams): Validated<GroupParams> {
  const table = viewParams(raw)
  return table.ok ? { ok: true, value: { ...table.value, group: raw.path['group'] ?? '' } } : table
}

/** What every change is asked with; `more`: what is left of the body, for the kind to look at. */
function common(
  body: Record<string, unknown>,
): Validated<Omit<AddInput, 'column' | 'open'> & { readonly more: Record<string, unknown> }> {
  const { id: sentId, person: sentPerson, baseVersionId: sentBase, confirmed, ...more } = body
  const [id, person, baseVersionId] = [parseId(sentId), parseId(sentPerson), parseId(sentBase)]
  if (id === null) return invalid('id')
  if (person === null) return invalid('person')
  if (baseVersionId === null) return invalid('baseVersionId')
  if (typeof confirmed !== 'boolean') return invalid('confirmed')
  return { ok: true, value: { id, person, baseVersionId, confirmed, more } }
}
// A JSON body holds JSON values.
const jsonOf = (value: unknown): JsonValue => (value ?? null) as JsonValue

const isOpenColumn = (value: unknown): value is OpenColumn => {
  if (typeof value !== 'object' || value === null) return false
  const { role, may, ...others } = value as Record<string, unknown>
  return typeof role === 'string' && (may === 'see' || may === 'write') && !isStrange(others)
}
const byRole = (one: OpenColumn, other: OpenColumn): number =>
  one.role < other.role ? -1 : one.role > other.role ? 1 : 0

export function validateAdd(body: Record<string, unknown>): Validated<AddInput> {
  const asked = common(body)
  if (!asked.ok) return asked
  const { more, ...rest } = asked.value
  const { column, open = [], ...others } = more
  // Who can be chosen the answer to the question says, so the question itself chooses nobody.
  if (!Array.isArray(open) || !open.every(isOpenColumn)) return invalid('open')
  if (more['open'] !== undefined && !rest.confirmed) return invalid('open')
  if (isStrange(others)) return invalid('?')
  return { ok: true, value: { ...rest, column: jsonOf(column), open: open.toSorted(byRole) } }
}

export function validateAddMany(body: Record<string, unknown>): Validated<AddManyInput> {
  const asked = common(body)
  if (!asked.ok) return asked
  const { more, ...rest } = asked.value
  const { columns, open, ...others } = more
  // each once and none but those there are; the same choice is the same request in whatever order it was made
  const groups = Array.isArray(open) ? OUTSIDE_GROUPS.filter((group) => open.includes(group)) : []
  if (!Array.isArray(open) || groups.length !== open.length) return invalid('open')
  return isStrange(others)
    ? invalid('?')
    : { ok: true, value: { ...rest, columns: jsonOf(columns), open: groups } }
}

/** `confirmed` is not asked: the page has asked the person, and what stays is said in the answer. */
export function validateArchiveMany(body: Record<string, unknown>): Validated<ArchiveManyInput> {
  const asked = common({ ...body, confirmed: true })
  if (!asked.ok) return asked
  const { id, person, baseVersionId, more } = asked.value
  const { fields, ...others } = more
  const isList = isNames(fields) && fields.length > 0 && fields.length <= MAX_ADDED
  if (!isList || new Set(fields).size !== fields.length) return invalid('fields')
  if (isStrange(others) || Object.hasOwn(body, 'confirmed')) return invalid('?')
  return { ok: true, value: { id, person, baseVersionId, fields } }
}

/** Of one column; `others`: what is left of the body. */
function named(
  body: Record<string, unknown>,
): Validated<ArchiveInput & { readonly others: Record<string, unknown> }> {
  const asked = common(body)
  if (!asked.ok) return asked
  const { more, ...rest } = asked.value
  const { field, ...others } = more
  if (typeof field !== 'string') return invalid('field')
  return { ok: true, value: { ...rest, field, others } }
}

export function validateRename(body: Record<string, unknown>): Validated<RenameInput> {
  const asked = named(body)
  if (!asked.ok) return asked
  const { others, ...rest } = asked.value
  const { label, ...strange } = others
  return isStrange(strange) ? invalid('?') : { ok: true, value: { ...rest, label: jsonOf(label) } }
}

export function validateArchive(body: Record<string, unknown>): Validated<ArchiveInput> {
  const asked = named(body)
  if (!asked.ok) return asked
  const { others, ...rest } = asked.value
  return isStrange(others) ? invalid('?') : { ok: true, value: rest }
}

export function validateRestore(body: Record<string, unknown>): Validated<RestoreInput> {
  const asked = named(body)
  if (!asked.ok) return asked
  const { others, ...rest } = asked.value
  const { label, ...strange } = others
  if (isStrange(strange)) return invalid('?')
  return { ok: true, value: label === undefined ? rest : { ...rest, label: jsonOf(label) } }
}

const isNames = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((one) => typeof one === 'string')

export function validateLayout(body: Record<string, unknown>): Validated<LayoutInput> {
  const asked = common(body)
  if (!asked.ok) return asked
  const { more, ...rest } = asked.value
  const { order, hidden, taken = [], ...others } = more
  if (!isNames(order)) return invalid('order')
  if (!isNames(hidden)) return invalid('hidden')
  if (!isNames(taken)) return invalid('taken')
  return isStrange(others) ? invalid('?') : { ok: true, value: { ...rest, order, hidden, taken } }
}

const isListed = (value: unknown): value is readonly unknown[] =>
  Array.isArray(value) && value.length <= MAX_LISTED

/** Every name without what stands around it, so that the same names are the same request. */
function namesOf(all: readonly unknown[], at: string): Validated<readonly string[]> {
  const fields = all.flatMap((one, i) =>
    typeof one === 'string' ? [] : [{ field: `${at}.${String(i)}`, rule: 'type' }],
  )
  if (fields.length > 0) return { ok: false, fields }
  return { ok: true, value: all.filter((one) => typeof one === 'string').map((one) => one.trim()) }
}
const isNamed = (
  value: unknown,
): value is { readonly option: string; readonly label?: unknown } => {
  if (typeof value !== 'object' || value === null) return false
  const { option, ...others } = value as Record<string, unknown>
  return typeof option === 'string' && Object.keys(others).every((key) => key === 'label')
}

export function validateOptions(body: Record<string, unknown>): Validated<OptionsInput> {
  const asked = named(body)
  if (!asked.ok) return asked
  const { others, ...rest } = asked.value
  const { names: sent, added: sentNew, closed, opened, ...strange } = others
  if (!isListed(sent) || !sent.every(isNamed)) return invalid('names')
  if (!isListed(sentNew)) return invalid('added')
  if (!isListed(closed) || !isNames(closed)) return invalid('closed')
  if (!isListed(opened) || !isNames(opened)) return invalid('opened')
  if (isStrange(strange)) return invalid('?')
  const labels = namesOf(
    sent.map(({ label }) => label),
    'names',
  )
  if (!labels.ok) return labels
  const added = namesOf(sentNew, 'added')
  if (!added.ok) return added
  const names = sent.map(({ option }, i) => ({ option, label: labels.value[i] ?? '' }))
  return { ok: true, value: { ...rest, names, added: added.value, closed, opened } }
}

/** Without what stands around it; undefined: it says nothing else than that it stays. Null: it is no text. */
const textOf = (value: unknown): string | null | undefined =>
  value === undefined ? undefined : typeof value === 'string' ? value.trim() : null

function placeNamed(value: unknown): PlacesInput['names'][number] | null {
  if (typeof value !== 'object' || value === null) return null
  const { place, group: sentGroup, label: sentLabel, ...others } = value as Record<string, unknown>
  const [group, label] = [textOf(sentGroup), textOf(sentLabel)]
  if (typeof place !== 'number' || group === null || label === null || isStrange(others))
    return null
  const said = {
    ...(group === undefined ? {} : { group }),
    ...(label === undefined ? {} : { label }),
  }
  return { place, ...said }
}
function placeAdded(value: unknown): PlacesInput['added'][number] | null {
  if (typeof value !== 'object' || value === null) return null
  const { group: sentGroup, label: sentLabel, after, ...others } = value as Record<string, unknown>
  const [group, label] = [textOf(sentGroup), textOf(sentLabel)]
  const isIt = typeof group === 'string' && typeof label === 'string' && typeof after === 'string'
  return isIt && !isStrange(others) ? { group, label, after } : null
}

export function validatePlaces(body: Record<string, unknown>): Validated<PlacesInput> {
  const asked = named(body)
  if (!asked.ok) return asked
  const { others, ...rest } = asked.value
  const { names: sent, added: sentNew, removesLast, ...strange } = others
  const names = eachOf(sent, MAX_LISTED, placeNamed)
  if (names === null) return invalid('names')
  const added = eachOf(sentNew, MAX_LISTED, placeAdded)
  if (added === null) return invalid('added')
  if (typeof removesLast !== 'boolean') return invalid('removesLast')
  if (isStrange(strange)) return invalid('?')
  return { ok: true, value: { ...rest, names, added, removesLast } }
}

/**
 * More than the engine lets through (CARD_LIMITS), so that whoever has too much of something hears from it of what; what
 * is empty goes before it counts.
 */
const MOST = {
  tabs: 2 * CARD_LIMITS.tabs,
  boxes: 2 * CARD_LIMITS.boxes,
  fields: 2 * CARD_LIMITS.fields,
} as const

/** The list with each of it read; null when one cannot be, or there are too many. */
function eachOf<T>(value: unknown, most: number, read: (one: unknown) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length > most) return null
  const all = value.map(read)
  return all.some((one) => one === null) ? null : (all as T[])
}
/** The id, the name and what else is in it; null: it is no tab and no box. */
function partOf(value: unknown): {
  readonly head: Pick<CardBoxInput, 'id' | 'label'>
  readonly more: Record<string, unknown>
} | null {
  if (typeof value !== 'object' || value === null) return null
  const { id, label, ...more } = value as Record<string, unknown>
  if (typeof id !== 'string' && id !== null) return null
  if (label === undefined) return { head: { id }, more }
  return typeof label === 'string' ? { head: { id, label }, more } : null
}
const isFew = (names: readonly string[]): boolean => names.length <= MOST.fields

function cardBox(value: unknown): CardBoxInput | null {
  const part = partOf(value)
  if (part === null) return null
  const { off = false, fields, ...others } = part.more
  if (typeof off !== 'boolean' || !isNames(fields) || !isFew(fields) || isStrange(others))
    return null
  return { ...part.head, ...(off ? { off } : {}), fields }
}
function cardTab(value: unknown): CardTabInput | null {
  const part = partOf(value)
  if (part === null) return null
  const { boxes: sent, ...others } = part.more
  const boxes = eachOf(sent, MOST.boxes, cardBox)
  return boxes === null || isStrange(others) ? null : { ...part.head, boxes }
}

export function validateCardLayout(body: Record<string, unknown>): Validated<CardLayoutInput> {
  const asked = common(body)
  if (!asked.ok) return asked
  const { more, ...rest } = asked.value
  const { tabs: sent, hidden, ...others } = more
  const tabs = eachOf(sent, MOST.tabs, cardTab)
  if (tabs === null) return invalid('tabs')
  if (!isNames(hidden) || !isFew(hidden)) return invalid('hidden')
  return isStrange(others) ? invalid('?') : { ok: true, value: { ...rest, tabs, hidden } }
}

export function validateTableRevert(body: Record<string, unknown>): Validated<TableRevertInput> {
  const { id: sentId, person: sentPerson, patchId: sentPatch, ...others } = body
  const [id, person, patchId] = [parseId(sentId), parseId(sentPerson), parseId(sentPatch)]
  if (id === null) return invalid('id')
  if (person === null) return invalid('person')
  if (patchId === null) return invalid('patchId')
  return isStrange(others) ? invalid('?') : { ok: true, value: { id, person, patchId } }
}
