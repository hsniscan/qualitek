// What a definition must be to be a company template (decision 0033 §3): one that a new project can start
// with. One that could not is never saved. The client is told which rule it breaks; where, only the log.
import { adminRoleKeys, validateDefinition, writeJson, type JsonObject } from '@qualitek/definition'
import { MAX_DEFINITION_BYTES } from '../../packages/install-compute.ts'
import { MAX_LOGGED_PROBLEMS, type LoggedProblem } from '../../packages/install-problems.ts'

export interface TemplateProblem {
  readonly code: 'invalid_definition' | 'no_admin_role' | 'definition_too_large'
}

export interface TemplateCheck {
  /** Empty: it may be saved. */
  readonly problems: readonly TemplateProblem[]
  readonly logged: readonly LoggedProblem[]
}

/** What is asked beyond the validator, and how large the definition is. */
export function checkStart(document: JsonObject): {
  readonly adminRoles: readonly string[]
  readonly sizeBytes: number
  readonly problems: readonly TemplateProblem[]
} {
  const adminRoles = adminRoleKeys(document)
  const sizeBytes = Buffer.byteLength(writeJson(document), 'utf8')
  const problems = [
    ...(adminRoles.length === 0 ? [{ code: 'no_admin_role' as const }] : []),
    ...(sizeBytes > MAX_DEFINITION_BYTES ? [{ code: 'definition_too_large' as const }] : []),
  ]
  return { adminRoles, sizeBytes, problems }
}

export function checkTemplate(document: JsonObject): TemplateCheck {
  const errors = validateDefinition(document).filter(({ kind }) => kind !== 'info')
  if (errors.length > 0) {
    return {
      problems: [{ code: 'invalid_definition' }],
      logged: errors.slice(0, MAX_LOGGED_PROBLEMS).map(({ code, where }) => ({ code, where })),
    }
  }
  return { problems: checkStart(document).problems, logged: [] }
}
