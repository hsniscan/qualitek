/**
 * The install patch (decision 0012 §4): from EMPTY_INSTALL_BASE to a definition, by the generic diff of
 * patch/diff.ts. The root keys of the definition must follow the base's order, other keys last: composeProject writes
 * them so, and no patch can reorder the root.
 */
import type { JsonObject } from '../json/value.ts'
import { definitionPatch } from '../patch/diff.ts'
import type { DefinitionPatch } from '../patch/types.ts'
import { EMPTY_INSTALL_BASE } from './base.ts'

/**
 * The patch that turns EMPTY_INSTALL_BASE into `definition`: `applyPatch(EMPTY_INSTALL_BASE, installPatch(d))`
 * gives `d` (the same bytes under writeJson). The input is not changed; op values are shared with it. Throws
 * RangeError when the root keys are in another order.
 */
export function installPatch(definition: JsonObject): DefinitionPatch {
  return definitionPatch(EMPTY_INSTALL_BASE, definition)
}
