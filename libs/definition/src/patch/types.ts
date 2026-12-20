/** Types of a definition patch (decision 0006) and of the applier's result. */
import type { DefinitionError } from '../errors.ts'
import type { JsonObject, JsonPrimitive, JsonValue } from '../json/value.ts'
import type { ValidateOptions } from '../validate.ts'

export const PATCH_OPS = ['add', 'replace', 'remove'] as const
export type PatchOpName = (typeof PATCH_OPS)[number]

export interface PatchOp {
  readonly op: PatchOpName
  /** `/`-separated segments with JSON Pointer escapes; array elements by `id` (or by value), `-` appends. */
  readonly path: string
  /** Required for add and replace, absent for remove. */
  readonly value?: JsonValue
  /** Only on add into an array (path ending in `/-`): the id (or value) of the element to insert before. */
  readonly before?: JsonPrimitive
}

export interface DefinitionPatch {
  readonly ops: readonly PatchOp[]
}

export type PatchChange = 'added' | 'changed' | 'removed'

/** One touched top-level part: `part` is the section, `id` the part's id ('' for a whole section or a singleton). */
export interface PatchImpactPart {
  readonly part: string
  readonly id: string
  readonly change: PatchChange
  readonly paths: readonly string[]
}

export interface PatchImpact {
  readonly parts: readonly PatchImpactPart[]
  readonly counts: Readonly<Record<PatchChange, number>>
  /** Paths of workflow steps / states left without approvers (only with allowApprovalRemoval), sorted. */
  readonly approvalRemoved: readonly string[]
}

export interface ApplyPatchOptions extends ValidateOptions {
  /**
   * Allow a patch to leave a step or state that had approvers without any (decision 0006). Without it such a
   * patch fails with `patch.approval_removed`. Not passed to the validator.
   */
  readonly allowApprovalRemoval?: boolean
}

export type ApplyPatchResult =
  | { readonly ok: true; readonly definition: JsonObject; readonly impact: PatchImpact }
  | { readonly ok: false; readonly errors: readonly DefinitionError[] }

/** Outcome of one step: a value, or a problem (code + message) located by the caller. */
export type Step<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly code: string; readonly message: string }

export function done<T>(value: T): Step<T> {
  return { ok: true, value }
}

export function problem<T>(code: string, message: string): Step<T> {
  return { ok: false, code, message }
}
