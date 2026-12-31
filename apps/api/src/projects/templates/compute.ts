// The heavy, synchronous part of starting a project with a company template (decision 0033 §4): the same
// questions as when it was saved, because the rules may have changed since, and the patch that writes its
// definition into an empty project, proved to give it back. A stored document never changes, so this is
// done once per template and remembered; who may have the template is asked for every request.
import {
  deepFreeze,
  definitionPatch,
  EMPTY_INSTALL_BASE,
  type DefinitionPatch,
  type JsonObject,
  type PatchImpact,
} from '@qualitek/definition'
import { traceOf, type ErrorTrace } from '../../error-trace.ts'
import { replay } from '../../packages/install-compute.ts'
import { lruPart } from '../../packages/install-cache.ts'
import type { LoggedProblem } from '../../packages/install-problems.ts'
import { checkStart, checkTemplate, type TemplateProblem } from './checks.ts'

/** Everything that starting a project with one template writes, with the placeholder name. Frozen. */
export interface TemplateEntry {
  readonly definition: JsonObject
  readonly patch: DefinitionPatch
  readonly impact: PatchImpact
  /** Never empty. */
  readonly adminRoles: readonly string[]
  readonly sizeBytes: number
}

export type TemplateOutcome =
  | { readonly kind: 'ready'; readonly entry: TemplateEntry }
  | {
      readonly kind: 'rejected'
      readonly problems: readonly TemplateProblem[]
      readonly logged: readonly LoggedProblem[]
    }
  | { readonly kind: 'internal'; readonly reason: string; readonly trace?: ErrorTrace }

/** Never throws: an unexpected error would repeat for the same document, so it is a result too. */
export function computeTemplate(definition: JsonObject): TemplateOutcome {
  try {
    // jsonb keeps its own order of keys, so the root keys come in any.
    const patch = definitionPatch(EMPTY_INSTALL_BASE, definition, { order: 'any' })
    const replayed = replay(definition, patch)
    if (replayed.kind !== 'replayed') {
      // Either the definition is at fault, or the patch and with it the server. The replay runs the
      // validator, so a good definition is validated once.
      const { problems, logged } = checkTemplate(definition)
      if (problems.length > 0) return { kind: 'rejected', problems, logged }
      return replayed.kind === 'internal' ? replayed : { kind: 'internal', reason: 'patch_invalid' }
    }
    const { impact } = replayed
    const { adminRoles, sizeBytes, problems } = checkStart(definition)
    if (problems.length > 0) return { kind: 'rejected', problems, logged: [] }
    return {
      kind: 'ready',
      entry: deepFreeze({ definition, patch, impact, adminRoles, sizeBytes }),
    }
  } catch (error) {
    const reason = error instanceof Error ? error.name : 'unknown'
    return { kind: 'internal', reason, trace: traceOf(error) }
  }
}

export const REMEMBERED_BYTES = 8 * 1024 * 1024
export const REMEMBERED_TEMPLATES = 64

export interface TemplateCache {
  readonly get: (templateId: string) => TemplateOutcome | undefined
  readonly set: (templateId: string, outcome: TemplateOutcome) => void
}

/** The one used longest ago goes first. Each weighs at least its share, which bounds their number too. */
export const createTemplateCache = (): TemplateCache =>
  lruPart<TemplateOutcome>(REMEMBERED_BYTES, (outcome) =>
    Math.max(
      REMEMBERED_BYTES / REMEMBERED_TEMPLATES,
      outcome.kind === 'ready' ? outcome.entry.sizeBytes : 0,
    ),
  )
