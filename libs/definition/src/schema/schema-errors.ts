/**
 * Schema errors in the reference tools' report form: sorted by instance path; for a oneOf/anyOf failure the most
 * specific sub-error (deepest path, then smallest message) is shown; location 'a/b/0' or '$'; message cut at 300.
 */
import { definitionSchema, packageSchema } from '../generated/schemas.ts'
import { compareStr, head, pyStr } from '../json/py.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { schemaErrors } from './json-schema.ts'
import type { PathItem, SchemaError } from './json-schema.ts'

export const DEFINITION_SCHEMA_ID = pyStr(definitionSchema['$id'])
export const PACKAGE_SCHEMA_ID = pyStr(packageSchema['$id'])

const REGISTRY: ReadonlyMap<string, JsonObject> = new Map([
  [DEFINITION_SCHEMA_ID, definitionSchema],
  [PACKAGE_SCHEMA_ID, packageSchema],
])

export interface SchemaProblem {
  readonly loc: string
  readonly keyword: string
  readonly message: string
}

function comparePath(a: readonly PathItem[], b: readonly PathItem[]): number {
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i += 1) {
    const x = a[i] as PathItem
    const y = b[i] as PathItem
    if (x === y) continue
    if (typeof x === 'number' && typeof y === 'number') return x - y
    if (typeof x === 'string' && typeof y === 'string') return compareStr(x, y)
    return typeof x === 'number' ? -1 : 1
  }
  return a.length - b.length
}

function best(e: SchemaError): SchemaError {
  if (e.context.length === 0) return e
  return [...e.context].sort(
    (a, b) => b.path.length - a.path.length || compareStr(a.message, b.message),
  )[0] as SchemaError
}

function report(errors: readonly SchemaError[]): SchemaProblem[] {
  return [...errors]
    .sort((a, b) => comparePath(a.path, b.path))
    .map((e) => {
      const b = best(e)
      const loc = b.path.map(String).join('/') || e.path.map(String).join('/') || '$'
      return { loc, keyword: b.keyword, message: head(b.message, 300) }
    })
}

/** Problems of a project definition against schema/definition.schema.json. */
export function definitionSchemaProblems(d: JsonValue, isFloat = false): SchemaProblem[] {
  return report(schemaErrors(REGISTRY, DEFINITION_SCHEMA_ID, d, isFloat))
}

/**
 * Problems of a value against a schema of the caller, which can point into the two others by their address
 * ('definition.schema.json#/$defs/label'). It needs an '$id' next to theirs.
 */
export function schemaProblems(schema: JsonObject, value: JsonValue): SchemaProblem[] {
  const id = pyStr(schema['$id'])
  return report(schemaErrors(new Map([...REGISTRY, [id, schema]]), id, value))
}

/** Problems of a merged package object against schema/package.schema.json. */
export function packageSchemaProblems(p: JsonValue): SchemaProblem[] {
  return report(schemaErrors(REGISTRY, PACKAGE_SCHEMA_ID, p))
}
