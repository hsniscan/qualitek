// The bodies of what changes a table, and what the pages ask (decision 0031). An intent and no more: an
// id for the field or the arrangement, a place in the definition or a part of a definition is an unknown key, and that is refused.
// The column itself is checked by the engine (parseNewColumn), after the limit of the person.
import type { JsonValue } from '@qualitek/definition'
import type { OpenColumn } from '@qualitek/engine'
import { parseId } from '../ids.ts'
import type { Validated } from '../project-route.ts'
import type { RawParams } from '../route-params.ts'
import { viewParams } from '../views/routes.ts'

/** For whom the page asks (decision 0024 §4): another tab may have signed in as somebody else. */
interface Asking {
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

/** `?person=<id>`, once, and nothing else: a GET has no body to say it in. */
export function designParams(raw: RawParams): Validated<DesignParams> {
  const table = viewParams(raw)
  if (!table.ok) return table
  const { person: [sent, ...again] = [], ...others } = raw.query
  const person = parseId(sent)
  if (person === null || again.length > 0) return invalid('person')
  return isStrange(others) ? invalid('?') : { ok: true, value: { ...table.value, person } }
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

export function validateTableRevert(body: Record<string, unknown>): Validated<TableRevertInput> {
  const { id: sentId, person: sentPerson, patchId: sentPatch, ...others } = body
  const [id, person, patchId] = [parseId(sentId), parseId(sentPerson), parseId(sentPatch)]
  if (id === null) return invalid('id')
  if (person === null) return invalid('person')
  if (patchId === null) return invalid('patchId')
  return isStrange(others) ? invalid('?') : { ok: true, value: { id, person, patchId } }
}
