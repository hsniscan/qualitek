// The bodies of what changes the columns of a table, and what the pages ask (decision 0031). An intent and
// no more: an id for the field, a path or a part of a definition is an unknown key, and that is refused.
// The column itself is checked by the engine (parseNewColumn), after the limit of the person.
import type { JsonValue } from '@qualitek/definition'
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

export function validateRename(body: Record<string, unknown>): Validated<RenameInput> {
  const { id: sentId, person: sentPerson, baseVersionId: sentBase, ...more } = body
  const { field, label, confirmed, ...others } = more
  const [id, person, baseVersionId] = [parseId(sentId), parseId(sentPerson), parseId(sentBase)]
  if (id === null) return invalid('id')
  if (person === null) return invalid('person')
  if (baseVersionId === null) return invalid('baseVersionId')
  if (typeof field !== 'string') return invalid('field')
  if (typeof confirmed !== 'boolean') return invalid('confirmed')
  if (isStrange(others)) return invalid('?')
  const asked = { field, label: (label ?? null) as JsonValue, confirmed }
  return { ok: true, value: { id, person, baseVersionId, ...asked } }
}

export function validateAdd(body: Record<string, unknown>): Validated<AddInput> {
  const { id: sentId, person: sentPerson, baseVersionId: sentBase, ...more } = body
  const { column, confirmed, ...others } = more
  const [id, person, baseVersionId] = [parseId(sentId), parseId(sentPerson), parseId(sentBase)]
  if (id === null) return invalid('id')
  if (person === null) return invalid('person')
  if (baseVersionId === null) return invalid('baseVersionId')
  if (typeof confirmed !== 'boolean') return invalid('confirmed')
  if (isStrange(others)) return invalid('?')
  // A JSON body holds JSON values.
  return {
    ok: true,
    value: { id, person, baseVersionId, column: (column ?? null) as JsonValue, confirmed },
  }
}

export function validateTableRevert(body: Record<string, unknown>): Validated<TableRevertInput> {
  const { id: sentId, person: sentPerson, patchId: sentPatch, ...others } = body
  const [id, person, patchId] = [parseId(sentId), parseId(sentPerson), parseId(sentPatch)]
  if (id === null) return invalid('id')
  if (person === null) return invalid('person')
  if (patchId === null) return invalid('patchId')
  return isStrange(others) ? invalid('?') : { ok: true, value: { id, person, patchId } }
}
