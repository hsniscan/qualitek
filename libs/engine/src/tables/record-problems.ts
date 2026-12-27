/** Records that could not be written after a change of a table, though the definition is valid (decision 0031 §9). */
import type { JsonObject } from '@qualitek/definition'
import { compileRecords, HARMLESS } from '../records/model/compile.ts'

export function newRecordProblems(
  before: JsonObject,
  after: JsonObject,
): readonly { readonly code: string; readonly where: string }[] {
  const said = (definition: JsonObject): readonly string[] =>
    compileRecords(definition).problems.map((one) => JSON.stringify(one))
  const known = new Set(said(before))
  return compileRecords(after)
    .problems.filter((one) => !HARMLESS.includes(one.reason) && !known.has(JSON.stringify(one)))
    .map(({ type, path, reason }) => ({ code: reason, where: `record_types.${type}.${path}` }))
}
