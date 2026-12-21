// What install_rejected tells the client (decision 0012 §7): codes with the parameters the screen
// needs to build its message in two languages. Every parameter is an id from the catalog or from a
// package, never user data. A problem without such a code becomes `invalid_definition`; its code and
// place go to the log only.
import type { DefinitionError } from '@qualitek/definition'

export type InstallProblem =
  | { readonly code: 'requirement_missing'; readonly package: string; readonly requires: string }
  | {
      readonly code: 'major_mismatch'
      readonly package: string
      readonly requires: string
      readonly major: string
      readonly found: string
    }
  | {
      readonly code: 'id_collision'
      readonly section: string
      readonly id: string
      readonly package: string
      readonly installedBy: string
    }
  | {
      readonly code: 'field_collision'
      readonly package: string
      readonly recordType: string
      readonly fields: readonly string[]
    }
  | { readonly code: 'no_admin_role' | 'definition_too_large' | 'invalid_definition' }

/** A problem as it may be logged: the library's code and the place in the definition. */
export interface LoggedProblem {
  readonly code: string
  readonly where: string
}

/** How many problems of an invalid definition one log line carries (decision 0012 §8). */
export const MAX_LOGGED_PROBLEMS = 20

/** The problem's parameters when every named one is a string, else undefined. */
function texts<K extends string>(
  problem: DefinitionError,
  names: readonly K[],
): Readonly<Record<K, string>> | undefined {
  const pairs = names.map((name) => [name, problem.params?.[name]] as const)
  return pairs.every(([, value]) => typeof value === 'string')
    ? (Object.fromEntries(pairs) as Record<K, string>)
    : undefined
}

/** The coded problem, or undefined when the client gets only `invalid_definition`. */
function coded(problem: DefinitionError): InstallProblem | undefined {
  switch (problem.code) {
    case 'package.requirement_missing': {
      const p = texts(problem, ['package', 'requires'])
      return p && { code: 'requirement_missing', ...p }
    }
    case 'package.major_mismatch': {
      const p = texts(problem, ['package', 'requires', 'major', 'found'])
      return p && { code: 'major_mismatch', ...p }
    }
    case 'package.id_collision': {
      const p = texts(problem, ['section', 'id', 'package', 'installedBy'])
      return p && { code: 'id_collision', ...p }
    }
    case 'package.extension_field_exists': {
      const p = texts(problem, ['package', 'recordType'])
      const fields = problem.params?.['fields']
      return p && Array.isArray(fields)
        ? { code: 'field_collision', ...p, fields: fields as readonly string[] }
        : undefined
    }
    default:
      return undefined
  }
}

export interface Rejection {
  readonly problems: readonly InstallProblem[]
  /** Only for problems the client sees as `invalid_definition`; at most MAX_LOGGED_PROBLEMS. */
  readonly logged: readonly LoggedProblem[]
}

/** Coded problems in the library's order, then one `invalid_definition` for all the others. */
export function rejectionOf(errors: readonly DefinitionError[]): Rejection {
  const pairs = errors.map((error) => ({ error, problem: coded(error) }))
  const others = pairs.filter((p) => p.problem === undefined).map((p) => p.error)
  return {
    problems: [
      ...pairs.flatMap((p) => (p.problem === undefined ? [] : [p.problem])),
      ...(others.length > 0 ? [{ code: 'invalid_definition' as const }] : []),
    ],
    logged: others.slice(0, MAX_LOGGED_PROBLEMS).map(({ code, where }) => ({ code, where })),
  }
}
