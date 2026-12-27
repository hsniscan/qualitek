/**
 * The end that every change of a table has in common (decision 0031 §8): from the definition before and after to the patch,
 * the patch that takes it back and what is stored, or why it is refused.
 */
import { applyPatch, definitionPatch, validateDefinition } from '@qualitek/definition'
import type { DefinitionError, DefinitionPatch, JsonObject } from '@qualitek/definition'
import { refused } from './refusal.ts'
import type { Refused } from './refusal.ts'

/** The database keeps no order of keys (roles/finish.ts). */
const ANY = { order: 'any' } as const

export interface TablePatch {
  readonly ok: true
  readonly patch: DefinitionPatch
  /** `applyPatch(definition, inverse)` gives the definition as it was, but for the order of keys. */
  readonly inverse: DefinitionPatch
  readonly definition: JsonObject
}

/** Why a column is kept is asked of one definition column after column, and what was asked once is never changed. */
const OUTDATED = new WeakMap<JsonObject, boolean>()

/** Not valid by the rules of today: nothing can be changed in it, by nobody. */
export function isOutdated(definition: JsonObject): boolean {
  const known = OUTDATED.get(definition)
  if (known !== undefined) return known
  const isSo = validateDefinition(definition).some(({ kind }) => kind !== 'info')
  OUTDATED.set(definition, isSo)
  return isSo
}

const problemOf = ({ code, where }: DefinitionError): { code: string; where: string } => ({
  code,
  where,
})

export function finish(definition: JsonObject, next: JsonObject): TablePatch | Refused {
  const patch = definitionPatch(definition, next, ANY)
  const applied = applyPatch(definition, patch)
  if (!applied.ok) {
    if (isOutdated(definition)) return refused({ code: 'definition_outdated' })
    const problems = applied.errors.filter(({ kind }) => kind !== 'info').map(problemOf)
    return refused({ code: 'column_rejected', problems })
  }
  const inverse = definitionPatch(applied.definition, definition, ANY)
  return { ok: true, patch, inverse, definition: applied.definition }
}
