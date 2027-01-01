/**
 * Shared state of one validation run (port of tools/validate.py `Validator`): the definition, the reference model
 * built from it, and the accumulators (errors, the derived-field dependency graph, the reference notes used by the
 * ownership checks). The definition is never changed; only the run's own accumulators grow.
 */
import type { DefinitionError, DefinitionErrorParams } from '../errors.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'

/** A field definition as the validator sees it: a definition field or one the engine adds. */
export type FieldDef = JsonObject

export interface Group {
  readonly items: ReadonlySet<string>
  readonly fields: JsonObject
  readonly over: JsonValue | undefined
}

export interface RecordModel {
  readonly fields: Record<string, FieldDef>
  readonly measures: JsonObject
  readonly builtin: boolean
  readonly childrenOf: string[]
}

/** A resolved reference, reported for the ownership checks (Python `note()`). */
export type Ref =
  | readonly ['rt', string]
  | readonly ['field', string, string]
  | readonly ['setting', string]
  | readonly ['role', string]
  | readonly ['list', string]
  | readonly ['imp', string]
  | readonly ['literal', string, string, string]

export interface Note {
  readonly where: string
  readonly ref: Ref
}

/** Key of a derived field in the dependency graph: record type and field key ('group.field' inside a group). */
export type DepKey = string

/** An option that something other than a record names. */
export interface OptionUse {
  /** As the validator says a place. */
  readonly where: string
  readonly list: string
  readonly option: string
}

export interface State {
  readonly d: JsonObject
  readonly langs: JsonValue
  readonly settings: JsonObject
  readonly options: JsonObject
  readonly roles: JsonObject
  readonly views: JsonObject
  readonly metrics: JsonObject
  readonly templates: JsonObject
  readonly rules: ReadonlyMap<JsonValue, JsonObject>
  readonly workflows: JsonObject
  readonly rts: Map<string, RecordModel>
  readonly groups: Map<string, Map<string, Group>>
  readonly roleMembers: Readonly<Record<string, number>> | undefined
  readonly errors: DefinitionError[]
  readonly dep: Map<DepKey, Set<DepKey>>
  readonly notes: Note[]
  /** Not among the notes: those are what the ownership checks go by. */
  readonly optionUses: OptionUse[]
}

export function depKey(rt: string, key: string): DepKey {
  return JSON.stringify([rt, key])
}

export function parseDepKey(k: DepKey): [string, string] {
  return JSON.parse(k) as [string, string]
}

/** Record a cross-reference error; `params` name what the place alone does not. */
export function err(
  v: State,
  where: string,
  code: string,
  message: string,
  params?: DefinitionErrorParams,
): void {
  const problem: DefinitionError = { kind: 'ref', where, code, message }
  v.errors.push(params === undefined ? problem : { ...problem, params })
}

/** Record a resolved reference for the ownership checks. */
export function note(v: State, where: string, ref: Ref): void {
  v.notes.push({ where, ref })
}

/** Reference context of a condition or value: which record types 'this', 'source', 'item', 'lookup' mean. */
export interface Ctx {
  readonly this?: string | undefined
  readonly source?: string | undefined
  readonly item?: string | undefined
  readonly lookup?: string | undefined
  /** The 'through' fields of the link a rule 'set' writes into (for 'link.' values). */
  readonly link?: JsonObject | undefined
  /** Option list of the field group a rollup's 'where' is evaluated in. */
  readonly groupOver?: JsonValue | undefined
}

export function but(c: Ctx, changes: Ctx): Ctx {
  return { ...c, ...changes }
}
