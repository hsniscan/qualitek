/**
 * The whole answer to a column that is added to a table, before anything is written (decision 0031 §3 to §5): the patch,
 * the patch that takes it back, the new definition and what it does, or why it is refused. Pure. Who asks, how often, what
 * is true under the lock and whether something was written into the column is asked by the caller.
 */
import { applyPatch, definitionPatch, setIn, validateDefinition } from '@qualitek/definition'
import type { DefinitionError, DefinitionPatch, JsonObject } from '@qualitek/definition'
import { arr, entries, get, has, strings } from '@qualitek/definition/json'
import { compileAccess } from '../access/index.ts'
import type { Label } from '../access/column-names.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { CompiledTable } from '../access/view-compile.ts'
import type { AddColumn, NewColumn } from './column.ts'
import { columnEffect } from './effect.ts'
import type { ColumnEffect } from './effect.ts'
import { isNameTaken } from './names.ts'
import { isOutsideRole } from './outside-role.ts'
import { inlineTable, placeOf, placesOf } from './places.ts'
import { refused } from './refusal.ts'
import type { Refused } from './refusal.ts'

/** Of a table with every group taken apart. A list is asked for at most 200 fields, and some are no columns of it. */
export const MAX_COLUMNS = 180
/** 'field_' and what crypto makes of six bytes. */
const FIELD_ID = /^field_[0-9a-f]{12}$/u
/** The database keeps no order of keys (roles/finish.ts). */
const ANY = { order: 'any' } as const

export interface ColumnPlan {
  readonly ok: true
  /** The id of the field that is added. */
  readonly field: string
  readonly patch: DefinitionPatch
  /** `applyPatch(definition, inverse)` gives the definition as it was, but for the order of keys. */
  readonly inverse: DefinitionPatch
  readonly definition: JsonObject
  readonly effect: ColumnEffect
}

/** Not valid by the rules of today: nothing can be changed in it, by nobody. */
export const isOutdated = (definition: JsonObject): boolean =>
  validateDefinition(definition).some(({ kind }) => kind !== 'info')

/** The name in every language of the project: one is asked for. */
const namesIn = (definition: JsonObject, name: string): Label =>
  Object.fromEntries(
    strings(get(get(definition, 'project'), 'languages')).map((language) => [language, name]),
  )

function fieldOf(column: NewColumn, label: Label): JsonObject {
  const { unit, decimals } = column.type === 'number' ? column : {}
  return {
    type: column.type,
    label,
    custom: true,
    ...(unit === undefined ? {} : { unit }),
    ...(decimals === undefined ? {} : { decimals }),
    ...(column.type === 'date' && column.happened === true ? { happened: true } : {}),
  }
}

/**
 * Hidden from every role that is not of the house: also from one that does not read the records today, for somebody may
 * let it read them later, and from one that names the fields it sees, for somebody may take that list away. A role of
 * the house that names what it sees is given it.
 */
function withRoles(definition: JsonObject, type: string, field: string): JsonObject {
  return entries(get(definition, 'roles')).reduce((d, [id, role]) => {
    const isOutside = isOutsideRole(role)
    if (!isOutside && !has(get(role, 'visible_fields'), type)) return d
    const list = isOutside ? 'hidden_fields' : 'visible_fields'
    const now = strings(get(get(role, list), type))
    return setIn(d, ['roles', id, list], {
      ...(get(role, list) as JsonObject | undefined),
      [type]: [...now, field],
    })
  }, definition)
}

function withColumn(
  definition: JsonObject,
  { id: view, recordType }: CompiledTable,
  column: NewColumn,
  field: string,
): JsonObject {
  const at = get(get(definition, 'views'), view)
  const columns = arr(get(at, 'columns'))
  const place = columns.findIndex((one) => placeOf(one) === column.after) + 1
  const filters = strings(get(at, 'filters'))
  const added = [
    [
      ['record_types', recordType, 'fields', field],
      fieldOf(column, namesIn(definition, column.label)),
    ],
    [['views', view, 'columns'], columns.toSpliced(place, 0, field)],
    [
      ['views', view, 'filters'],
      [...filters, field],
    ],
  ] as const
  const drawn = added.reduce((d, [path, value]) => setIn(d, path, value), definition)
  return withRoles(drawn, recordType, field)
}

const problemOf = ({ code, where }: DefinitionError): { code: string; where: string } => ({
  code,
  where,
})

/**
 * `field`: the id of the new field, from the caller, who makes it at random; RangeError when it is no such id or in use.
 * `compiled`: that of `definition`, where the caller has it.
 */
export function planAddColumn(
  definition: JsonObject,
  { view, column }: AddColumn,
  field: string,
  compiled: CompiledAccess = compileAccess(definition),
): ColumnPlan | Refused {
  const table = inlineTable(compiled, view)
  if (table === null) return refused({ code: 'not_found' })
  const { recordType } = table
  const type = get(get(definition, 'record_types'), recordType)
  if (!FIELD_ID.test(field) || has(get(type, 'fields'), field))
    throw new RangeError(`'${field}' cannot be the id of a new field`)
  const place = placesOf(definition, table).find(({ after }) => after === column.after)
  if (place === undefined)
    return refused({ code: 'validation_failed', problems: [{ at: 'after', rule: 'enum' }] })
  if (isNameTaken(definition, compiled, recordType, namesIn(definition, column.label)))
    return refused({ code: 'column_name_taken' })
  if (table.columns.length >= MAX_COLUMNS)
    return refused({ code: 'table_full', limit: MAX_COLUMNS })

  const next = withColumn(definition, table, column, field)
  const patch = definitionPatch(definition, next, ANY)
  const applied = applyPatch(definition, patch)
  if (!applied.ok) {
    if (isOutdated(definition)) return refused({ code: 'definition_outdated' })
    const problems = applied.errors.filter(({ kind }) => kind !== 'info').map(problemOf)
    return refused({ code: 'column_rejected', problems })
  }
  return {
    ok: true,
    field,
    patch,
    inverse: definitionPatch(applied.definition, definition, ANY),
    definition: applied.definition,
    effect: columnEffect(applied.definition, { table, after: place.label, field }),
  }
}
