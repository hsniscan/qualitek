/**
 * Errors are data. Every problem found by the library has a stable machine `code` (the UI translates codes later),
 * a location `where` in the validator's dotted style ('' when the problem has no location) and an English
 * `message` equal to the Python reference tools' message, so the two implementations can be compared.
 */
export type DefinitionErrorKind = 'load' | 'schema' | 'ref' | 'package' | 'patch' | 'info'

export interface DefinitionError {
  readonly kind: DefinitionErrorKind
  readonly where: string
  readonly code: string
  readonly message: string
}

export function definitionError(
  kind: DefinitionErrorKind,
  code: string,
  where: string,
  message: string,
): DefinitionError {
  return { kind, code, where, message }
}

/**
 * The text of a compose problem as tools/compose.py prints it (without the leading '  - '): `where: message`, or
 * `message` without a location; a package-schema problem (code 'package.schema.*') starts with '[schema] '.
 */
export function renderProblem(e: DefinitionError): string {
  const schema = e.code.startsWith('package.schema.') ? '[schema] ' : ''
  return `${schema}${e.where === '' ? '' : `${e.where}: `}${e.message}`
}

/**
 * The line tools/validate.py prints for this error (without the leading '  - '): `[kind] where: message`, or
 * `[kind] message` without a location; package problems print as `[package] ` + renderProblem.
 */
export function renderError(e: DefinitionError): string {
  if (e.kind === 'package') return `[package] ${renderProblem(e)}`
  return e.where === '' ? `[${e.kind}] ${e.message}` : `[${e.kind}] ${e.where}: ${e.message}`
}

/** A compose / package problem. */
export function packageProblem(code: string, where: string, message: string): DefinitionError {
  return { kind: 'package', code, where, message }
}

/** A definition-patch problem; `where` names the op and its path, e.g. `ops[2] /views/x/columns/y`. */
export function patchError(code: string, where: string, message: string): DefinitionError {
  return { kind: 'patch', code, where, message }
}

/** Errors that make a definition invalid (everything but 'info'). */
export function countErrors(errors: readonly DefinitionError[]): number {
  return errors.filter((e) => e.kind !== 'info').length
}
