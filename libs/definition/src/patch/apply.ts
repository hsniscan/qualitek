/**
 * applyPatch (decision 0006): check the patch shape, apply its ops in order to an immutable view of the definition,
 * validate the result with validateDefinition, refuse to take approval away from a step or state unless
 * `allowApprovalRemoval` is set, and return the new definition with its impact summary. All or nothing: on any
 * problem the result carries only errors and the given definition is never changed.
 */
import { countErrors } from '../errors.ts'
import { isObject } from '../json/value.ts'
import type { JsonValue } from '../json/value.ts'
import { validateDefinition } from '../validate.ts'
import { approvalRemovals, approvalRemovedError } from './approval.ts'
import { summarizeImpact } from './impact.ts'
import { applyOps } from './ops.ts'
import { checkPatchShape } from './shape.ts'
import type { ApplyPatchOptions, ApplyPatchResult } from './types.ts'

export function applyPatch(
  definition: JsonValue,
  patch: unknown,
  options: ApplyPatchOptions = {},
): ApplyPatchResult {
  const shape = checkPatchShape(patch)
  if (!shape.ok) return shape
  const applied = applyOps(definition, shape.ops)
  if (!applied.ok) return applied
  const { allowApprovalRemoval = false, ...validateOptions } = options
  const removed = approvalRemovals(definition, applied.value)
  const refused = allowApprovalRemoval ? [] : removed.map(approvalRemovedError)
  const errors = [...refused, ...validateDefinition(applied.value, validateOptions)]
  if (countErrors(errors) > 0 || !isObject(applied.value)) return { ok: false, errors }
  const impact = summarizeImpact(definition, applied.value, shape.ops)
  return { ok: true, definition: applied.value, impact: { ...impact, approvalRemoved: removed } }
}
