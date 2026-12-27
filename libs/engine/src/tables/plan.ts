/**
 * The whole answer to a column that is added to a table, before anything is written (decision 0031 §3 to §5): the patch,
 * the patch that takes it back, the new definition and what it does, or why it is refused. Pure. Who asks, how often, what
 * is true under the lock and whether something was written into the column is asked by the caller.
 */
import { setIn } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, get, has, strings } from '@qualitek/definition/json'
import { compileAccess } from '../access/index.ts'
import type { AccessPerson } from '../access/index.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { CompiledTable } from '../access/view-compile.ts'
import { entryName } from '../access/view-columns.ts'
import { roleVersion } from '../roles/rights.ts'
import { listsFor, ownList } from './choice-lists.ts'
import type { AddColumn, NewColumn } from './column.ts'
import { columnEffect } from './effect.ts'
import type { ColumnEffect } from './effect.ts'
import { finish } from './finish.ts'
import type { TablePatch } from './finish.ts'
import { namesIn, takenIn } from './names.ts'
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
function ownParts(column: NewColumn, list: string): JsonObject {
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

/** Everything but the roles. */
function withColumn(
  definition: JsonObject,
  table: CompiledTable,
  column: NewColumn,
  ids: NewIds,
): JsonObject {
  const { id: view, recordType } = table
  const at = get(get(definition, 'views'), view)
  const columns = arr(get(at, 'columns'))
  const place = columns.findIndex((one) => entryName(one) === column.after) + 1
  const label = namesIn(definition, column.label)
  const field = { type: column.type, label, custom: true, ...ownParts(column, ids.list) }
  const options = column.type === 'choice' ? column.options : undefined
  const added: readonly (readonly [readonly string[], JsonValue])[] = [
    [['record_types', recordType, 'fields', ids.field], field],
    [['views', view, 'columns'], columns.toSpliced(place, 0, ids.field)],
    [
      ['views', view, 'filters'],
      [...strings(get(at, 'filters')), ids.field],
    ],
    ...(options === undefined
      ? []
      : [
          [
            ['option_lists', ids.list],
            ownList(definition, table, { label: column.label, options }),
          ] as const,
        ]),
  ]
  return added.reduce((d, [path, value]) => setIn(d, path, value), definition)
}

/** One in the archive counts: its values are still in the records. */
function checkIds(definition: JsonObject, recordType: string, { field, list }: NewIds): void {
  const type = get(get(definition, 'record_types'), recordType)
  const isKnown = ['fields', 'archived_fields'].some((part) => has(get(type, part), field))
  if (!FIELD_ID.test(field) || isKnown)
    throw new RangeError(`'${field}' cannot be the id of a new field`)
  if (!LIST_ID.test(list) || has(get(definition, 'option_lists'), list))
    throw new RangeError(`'${list}' cannot be the id of a new option list`)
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
  const list = column.type === 'choice' ? column.list : undefined
  if (list !== undefined && !listsFor(definition, table).some(({ id }) => id === list))
    return invalid('list', 'enum')
  const label = namesIn(definition, column.label)
  const taken = takenIn(definition, compiled, { type: recordType, label, view })
  if (taken !== null) return refused({ code: 'column_name_taken', takenIn: taken })
  if (table.columns.length >= MAX_COLUMNS)
    return refused({ code: 'table_full', limit: MAX_COLUMNS })
  const asked = openedIn(definition, open)
  if (!asked.ok) return asked

  const { opened } = asked
  const at = { type: recordType, field }
  const without = withColumn(definition, table, column, ids)
  const done = finish(definition, withRoles(without, at, opened))
  if (!done.ok) return done
  const after = roleVersion(done.definition)
  // where nothing is opened, that is the definition with everything closed
  const closed = opened.size === 0 ? { closed: after } : {}
  const opening = openingOf(without, { at, opened, ...closed })
  const may = mayOpen(opening, person)
  const no = checkOpened({ opening }, person)
  if (no !== null) return no
  const effect = columnEffect(done.definition, {
    ...{ table, after: place.label, field, compiled: after.compiled },
    mayOf: (role) => may.get(role) ?? [],
  })
  return { ...done, field, effect, opening }
}
