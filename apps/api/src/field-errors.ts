// A value the database refuses although the API's own check let it through (decision 0011 §6): the
// two may disagree on a character only the newer Unicode version knows.
import { invalidArgumentOf } from './db-error.ts'
import type { FieldProblem } from './projects/validation.ts'

/**
 * Runs a database call; a QK010 naming an argument that maps to a body field becomes that field's
 * error. Any other error is thrown on: an unmapped QK010 answers 400 invalid_request in
 * app.onError, as in 3a.
 */
export async function withFieldErrors<T>(
  fields: Readonly<Record<string, FieldProblem>>,
  call: () => Promise<T>,
): Promise<
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly problem: FieldProblem }
> {
  try {
    return { ok: true, value: await call() }
  } catch (error) {
    const argument = invalidArgumentOf(error)
    const problem = argument === undefined ? undefined : fields[argument]
    if (problem === undefined) throw error
    return { ok: false, problem }
  }
}
