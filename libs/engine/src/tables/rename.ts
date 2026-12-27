/**
 * Another name for a column (decision 0031 §9, "6b-2'nin tarifi"): only the label of its field changes, in every language of
 * the project. The id stays, and with it the values, the filters, the rules and the history. Pure, like planAddColumn.
 */
import { jsonEqual, setIn } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get, isString } from '@qualitek/definition/json'
import { labelOf } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import { compileAccess } from '../access/index.ts'
import type { CompiledAccess } from '../access/types.ts'
import { labelProblem } from './column.ts'
import { readersOf } from './effect.ts'
import type { NamedRole } from './effect.ts'
import { finish } from './finish.ts'
import type { TablePatch } from './finish.ts'
import { namesIn, readsField, takenIn } from './names.ts'
import type { FieldOf, TakenIn } from './names.ts'
import { ownColumns } from './own-columns.ts'
import { inlineTable } from './places.ts'
import { refused } from './refusal.ts'
import type { Refused } from './refusal.ts'

export interface OwnColumn {
  readonly view: string
  readonly field: string
}
export interface RenameColumn extends OwnColumn {
  /** One name for all languages, as parseColumnName gives it. */
  readonly label: string
}

export interface RenameEffect {
  readonly kind: 'rename'
  readonly label: Label
  readonly was: Label
  /** Every table that is read differently afterwards, also those that show the column of a linked record. */
  readonly tables: readonly Label[]
}
export interface RenamePlan extends TablePatch {
  readonly recordType: string
  readonly effect: RenameEffect
}

/** What the page says of a column before anything is asked of it; how many records have it only the database knows. */
export interface ColumnFacts {
  readonly ok: true
  readonly recordType: string
  readonly label: Label
  readonly type: string
  readonly unit?: string
  readonly isCustom: boolean
  /** Of the roles that read these records. */
  readonly sees: readonly NamedRole[]
}

const invalid = (at: string, rule: string): Refused =>
  refused({ code: 'validation_failed', problems: [{ at, rule }] })

/** The name in a request body without the space around it, by the rules of a new column. */
export function parseColumnName(
  input: JsonValue,
): { readonly ok: true; readonly label: string } | Refused {
  if (!isString(input)) return invalid('label', 'type')
  const label = input.trim()
  const wrong = labelProblem(label)
  return wrong === null ? { ok: true, label } : invalid('label', wrong)
}

interface Found {
  readonly ok: true
  readonly at: FieldOf
  readonly def: JsonValue | undefined
}
/** The field, when it is a column of the table by itself. */
function ownColumn(
  definition: JsonObject,
  { view, field }: OwnColumn,
  compiled: CompiledAccess,
): Found | Refused {
  const table = inlineTable(compiled, view)
  if (table === null) return refused({ code: 'not_found' })
  if (!ownColumns(definition, table).includes(field)) return invalid('field', 'enum')
  const { recordType: type } = table
  const def = get(get(get(get(definition, 'record_types'), type), 'fields'), field)
  return { ok: true, at: { type, field }, def }
}

/**
 * Where two columns would look the same: asked of the records of the field, and of those
 * whose tables show it past a link, where it stands alone in the heading as well.
 */
function takenBeside(
  definition: JsonObject,
  compiled: CompiledAccess,
  at: FieldOf,
  asked: { readonly label: Label; readonly view: string },
): TakenIn | null {
  const beyond = [...compiled.tables.values()].flatMap(({ recordType, columns, others }) =>
    [...columns, ...others].some((column) => readsField(column, at)) ? [recordType] : [],
  )
  for (const type of new Set([at.type, ...beyond])) {
    const taken = takenIn(definition, compiled, { ...asked, type, without: at })
    if (taken !== null) return taken
  }
  return null
}

/** The labels of the tables in which a name is another one. */
function changedTables(before: CompiledAccess, after: CompiledAccess): readonly Label[] {
  const namesOf = ({ tables }: CompiledAccess, view: string): string =>
    JSON.stringify(
      tables
        .get(view)
        ?.columns.map(({ name, longName, label, top }) => [...[name, longName, label], top?.label]),
    )
  return [...after.tables.values()]
    .filter(({ id }) => namesOf(before, id) !== namesOf(after, id))
    .map(({ label }) => label)
}

/** `compiled`: that of `definition`, where the caller has it. */
export function planRenameColumn(
  definition: JsonObject,
  { label: name, ...asked }: RenameColumn,
  compiled: CompiledAccess = compileAccess(definition),
): RenamePlan | Refused {
  const found = ownColumn(definition, asked, compiled)
  if (!found.ok) return found
  const { at, def } = found
  const label = namesIn(definition, name)
  const was = labelOf(def)
  if (jsonEqual({ ...was, ...label }, { ...was })) return invalid('label', 'same')
  const taken = takenBeside(definition, compiled, at, { label, view: asked.view })
  if (taken !== null) return refused({ code: 'column_name_taken', takenIn: taken })
  const path = ['record_types', at.type, 'fields', at.field, 'label']
  const done = finish(definition, setIn(definition, path, label))
  if (!done.ok) return done
  const tables = changedTables(compiled, compileAccess(done.definition))
  return { ...done, recordType: at.type, effect: { kind: 'rename', label, was, tables } }
}

/** Refused as planRenameColumn refuses a column it does not know. */
export function columnFacts(
  definition: JsonObject,
  asked: OwnColumn,
  compiled: CompiledAccess = compileAccess(definition),
): ColumnFacts | Refused {
  const found = ownColumn(definition, asked, compiled)
  if (!found.ok) return found
  const { at, def } = found
  const [type, unit] = [get(def, 'type'), get(def, 'unit')]
  const readers = readersOf(definition, compiled, at)
  return {
    ok: true,
    recordType: at.type,
    label: labelOf(def),
    type: isString(type) ? type : '',
    ...(isString(unit) ? { unit } : {}),
    isCustom: get(def, 'custom') === true,
    sees: readers.filter(({ sees }) => sees).map(({ role }) => role),
  }
}
