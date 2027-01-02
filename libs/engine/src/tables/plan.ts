/**
 * The whole answer to a column that is added to a table, before anything is written (decision 0031 §3 to §5): the patch,
 * the patch that takes it back, the new definition and what it does, or why it is refused. Pure. Who asks, how often, what
 * is true under the lock and whether something was written into the column is asked by the caller.
 */
import { setIn } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, has, strings } from '@qualitek/definition/json'
import { compileAccess } from '../access/index.ts'
import type { AccessPerson } from '../access/index.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { CompiledTable } from '../access/view-compile.ts'
import { entryName } from '../access/view-columns.ts'
import { roleVersion } from '../roles/rights.ts'
import { listsFor, ownList } from './choice-lists.ts'
import type { AddColumn, NewColumn, OpenColumn, WithoutPlace } from './column.ts'
import { addedEffect } from './effect.ts'
import type { AddedEffect, ColumnEffect } from './effect.ts'
import { finish } from './finish.ts'
import type { TablePatch } from './finish.ts'
import { namesIn, takenIn } from './names.ts'
import type { FieldOf } from './names.ts'
import { checkOpened, mayOpen, openedIn, openingOf, withRoles } from './open.ts'
import type { Opening } from './open.ts'
import { inlineTable, placesOf } from './places.ts'
import { invalid, refused } from './refusal.ts'
import type { Refused } from './refusal.ts'

/** Of a table with every group taken apart. A list is asked for at most 200 fields, and some are no columns of it. */
export const MAX_COLUMNS = 180
/** 'field_' and what crypto makes of six bytes. */
const FIELD_ID = /^field_[0-9a-f]{12}$/u
const LIST_ID = /^list_[0-9a-f]{12}$/u

/** From the caller, who makes them at random, never from a name and never from the request. */
export interface NewIds {
  readonly field: string
  /** Of the list that is written for the column alone; used with `options` only. */
  readonly list: string
}

export interface ColumnPlan extends TablePatch {
  /** The id of the field that is added. */
  readonly field: string
  readonly effect: ColumnEffect
  /** For checkOpened under the lock. */
  readonly opening: Opening
}

/** What the field says besides its name, by its type. */
function ownParts(column: WithoutPlace, list: string): JsonObject {
  switch (column.type) {
    case 'number': {
      const { unit, decimals } = column
      return {
        ...(unit === undefined ? {} : { unit }),
        ...(decimals === undefined ? {} : { decimals }),
      }
    }
    case 'date':
      return column.happened === true ? { happened: true } : {}
    case 'choice':
      return { options: column.list ?? list }
    default:
      return {}
  }
}

/** The field as the definition has it, and the list that is written for it alone. */
export function fieldNode(
  definition: JsonObject,
  table: CompiledTable,
  column: WithoutPlace,
  { list }: NewIds,
): { readonly node: JsonObject; readonly own: JsonObject | null } {
  const { type, label } = column
  const options = type === 'choice' ? column.options : undefined
  return {
    node: { type, label: namesIn(definition, label), custom: true, ...ownParts(column, list) },
    own: options === undefined ? null : ownList(definition, table, { label, options }),
  }
}

/** Everything but the roles. */
export function withColumn(
  definition: JsonObject,
  table: CompiledTable,
  column: NewColumn,
  ids: NewIds,
): JsonObject {
  const { id: view, recordType } = table
  const at = get(get(definition, 'views'), view)
  const columns = arr(get(at, 'columns'))
  const place = columns.findIndex((one) => entryName(one) === column.after) + 1
  const { node, own } = fieldNode(definition, table, column, ids)
  const added: readonly (readonly [readonly string[], JsonValue])[] = [
    [['record_types', recordType, 'fields', ids.field], node],
    [['views', view, 'columns'], columns.toSpliced(place, 0, ids.field)],
    [
      ['views', view, 'filters'],
      [...strings(get(at, 'filters')), ids.field],
    ],
    ...(own === null ? [] : [[['option_lists', ids.list], own] as const]),
  ]
  return added.reduce((d, [path, value]) => setIn(d, path, value), definition)
}

/** One in the archive counts: its values are still in the records. */
export function checkIds(
  definition: JsonObject,
  recordType: string,
  { field, list }: NewIds,
): void {
  const type = get(get(definition, 'record_types'), recordType)
  const isKnown =
    ['fields', 'archived_fields'].some((part) => has(get(type, part), field)) ||
    entries(get(type, 'field_groups')).some(([, group]) => has(get(group, 'fields'), field))
  if (!FIELD_ID.test(field) || isKnown)
    throw new RangeError(`'${field}' cannot be the id of a new field`)
  if (!LIST_ID.test(list) || has(get(definition, 'option_lists'), list))
    throw new RangeError(`'${list}' cannot be the id of a new option list`)
}

interface Given extends TablePatch {
  readonly opening: Opening
  readonly effect: AddedEffect
  readonly compiled: CompiledAccess
}
/** The end that a column and a field of a group have in common: `without` has it, and no role names it yet. */
export function givenTo(
  definition: JsonObject,
  without: JsonObject,
  {
    table,
    at,
    open,
  }: {
    readonly table: CompiledTable
    readonly at: FieldOf
    readonly open: readonly OpenColumn[]
  },
  person: AccessPerson,
): Given | Refused {
  const asked = openedIn(definition, open)
  if (!asked.ok) return asked
  const { opened } = asked
  const done = finish(definition, withRoles(without, at, opened))
  if (!done.ok) return done
  const after = roleVersion(done.definition)
  const { compiled } = after
  // where nothing is opened, that is the definition with everything closed
  const closed = opened.size === 0 ? { closed: after } : {}
  const opening = openingOf(without, { at, opened, ...closed })
  const may = mayOpen(opening, person)
  const no = checkOpened({ opening }, person)
  if (no !== null) return no
  const effect = addedEffect(done.definition, {
    ...{ table, field: at.field, compiled },
    mayOf: (role) => may.get(role) ?? [],
  })
  return { ...done, opening, effect, compiled }
}

/** What the definition offers for a list the column names; null: nothing is wrong with it. */
export function listProblem(
  definition: JsonObject,
  table: CompiledTable,
  column: WithoutPlace,
): Refused | null {
  const list = column.type === 'choice' ? column.list : undefined
  const isKnown = list === undefined || listsFor(definition, table).some(({ id }) => id === list)
  return isKnown ? null : invalid('list', 'enum')
}

/**
 * `ids`: RangeError when one is no such id or in use. `person`: who adds the column, with the roles of the moment.
 * `compiled`: that of `definition`, where the caller has it.
 */
export function planAddColumn(
  definition: JsonObject,
  { view, column, open = [] }: AddColumn,
  ids: NewIds,
  person: AccessPerson,
  compiled: CompiledAccess = compileAccess(definition),
): ColumnPlan | Refused {
  const table = inlineTable(compiled, view)
  if (table === null) return refused({ code: 'not_found' })
  const { recordType } = table
  const { field } = ids
  checkIds(definition, recordType, ids)
  const place = placesOf(definition, table).find(({ after }) => after === column.after)
  if (place === undefined) return invalid('after', 'enum')
  const wrong = listProblem(definition, table, column)
  if (wrong !== null) return wrong
  const label = namesIn(definition, column.label)
  const taken = takenIn(definition, compiled, { type: recordType, label, view })
  if (taken !== null) return refused({ code: 'column_name_taken', takenIn: taken })
  if (table.columns.length >= MAX_COLUMNS)
    return refused({ code: 'table_full', limit: MAX_COLUMNS })
  const without = withColumn(definition, table, column, ids)
  const done = givenTo(
    definition,
    without,
    { table, at: { type: recordType, field }, open },
    person,
  )
  if (!done.ok) return done
  const { patch, inverse, opening } = done
  const effect = { ...done.effect, after: place.label }
  return { ok: true, patch, inverse, definition: done.definition, field, effect, opening }
}
