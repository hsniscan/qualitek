// The bodies of adding a column to a table and of taking it back (decision 0031, "Adım 3"). An intent and
// no more: an id for the field, a path or a part of a definition is an unknown key, and that is refused.
// The column itself is checked by the engine (parseNewColumn), after the limit of the person.
import type { JsonValue } from '@qualitek/definition'
import { parseId } from '../ids.ts'
import type { Validated } from '../project-route.ts'

export interface AddInput {
  /** Made by the page; becomes the patch's id. A repeated request has the same one. */
  readonly id: string
  /** The version the page showed. */
  readonly baseVersionId: string
  /** Not checked yet. */
  readonly column: JsonValue
  /** False: only say what it would do. */
  readonly confirmed: boolean
}

export interface TableRevertInput {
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

export function validateAdd(body: Record<string, unknown>): Validated<AddInput> {
  const { id: sentId, baseVersionId: sentBase, column, confirmed, ...others } = body
  const [id, baseVersionId] = [parseId(sentId), parseId(sentBase)]
  if (id === null) return invalid('id')
  if (baseVersionId === null) return invalid('baseVersionId')
  if (typeof confirmed !== 'boolean') return invalid('confirmed')
  if (isStrange(others)) return invalid('?')
  // A JSON body holds JSON values.
  return {
    ok: true,
    value: { id, baseVersionId, column: (column ?? null) as JsonValue, confirmed },
  }
}

export function validateTableRevert(body: Record<string, unknown>): Validated<TableRevertInput> {
  const { id: sentId, patchId: sentPatch, ...others } = body
  const [id, patchId] = [parseId(sentId), parseId(sentPatch)]
  if (id === null) return invalid('id')
  if (patchId === null) return invalid('patchId')
  return isStrange(others) ? invalid('?') : { ok: true, value: { id, patchId } }
}
