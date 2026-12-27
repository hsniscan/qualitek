/**
 * The columns of a table as the page lists them to change one (decision 0031, "6b-2'nin tarifi"), and which of them are a
 * plain field of the table's own records: only the name of such a one can be changed here.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, get, has, isString, strings } from '@qualitek/definition/json'
import { labelOf } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { CompiledTable, TableColumn } from '../access/view-compile.ts'
import { inlineTable, labelAt, placeOf } from './places.ts'

export interface DesignColumn {
  /** Null: its name cannot be changed here. */
  readonly field: string | null
  /** As the view writes it (ColumnPlace.after). */
  readonly place: string
  readonly label: Label
  /** A part of the number people know the record by. */
  readonly isKey?: true
  /** Added in the project. */
  readonly isCustom?: true
  /** Of a column that shows a field of a linked record: what those records are called, when it is renamed there. */
  readonly of?: Label
}

const fieldsOf = (definition: JsonObject, type: string): JsonValue | undefined =>
  get(get(get(definition, 'record_types'), type), 'fields')

const added = (definition: JsonObject, { id }: CompiledTable): readonly string[] =>
  arr(get(get(get(definition, 'views'), id), 'extensions')).flatMap((one) =>
    strings(get(one, 'fields')),
  )
const listed = (definition: JsonObject, { id }: CompiledTable): readonly JsonValue[] =>
  arr(get(get(get(definition, 'views'), id), 'columns'))

/** The fields of its own records that are columns by themselves: no group, no place of a link, nothing past a link. */
export function ownColumns(definition: JsonObject, table: CompiledTable): readonly string[] {
  const fields = fieldsOf(definition, table.recordType)
  const names = [...listed(definition, table).filter(isString), ...added(definition, table)]
  return [...new Set(names)].filter((name) => has(fields, name))
}

/** The record type whose field stands under the heading, past a link; null: the heading is another name. */
function linkedField({ steps, place }: TableColumn): { type: string; field: string } | null {
  const last = steps.at(-1)
  if (steps.length < 2 || place !== null || last?.item !== null || last.index !== null) return null
  return { type: last.type, field: last.path }
}

/** From the left, then what other modules have added. Null: as `not_found` of planAddColumn. */
export function designColumns(
  definition: JsonObject,
  view: string,
  compiled: CompiledAccess,
): readonly DesignColumn[] | null {
  const table = inlineTable(compiled, view)
  if (table === null) return null
  const own = ownColumns(definition, table)
  const isRenamedThere = ({ type, field }: { type: string; field: string }): boolean =>
    [...compiled.tables.values()].some(
      (one) =>
        one.recordType === type &&
        one.edit === 'inline' &&
        ownColumns(definition, one).includes(field),
    )
  const places = [...listed(definition, table).map(placeOf), ...added(definition, table)]
  return [...new Set(places)].flatMap((place): readonly DesignColumn[] => {
    const label = labelAt(definition, table, place)
    // one that names what is not there is drawn nowhere
    if (Object.keys(label).length === 0) return []
    const column = table.columns.find(({ path }) => path === place)
    if (!own.includes(place)) {
      const linked = column === undefined ? null : linkedField(column)
      const of =
        linked !== null && isRenamedThere(linked)
          ? labelOf(get(get(definition, 'record_types'), linked.type))
          : null
      return [{ field: null, place, label, ...(of === null ? {} : { of }) }]
    }
    const isCustom = get(get(fieldsOf(definition, table.recordType), place), 'custom') === true
    return [
      {
        ...{ field: place, place, label },
        ...(column?.inNumber == null ? {} : { isKey: true as const }),
        ...(isCustom ? { isCustom: true as const } : {}),
      },
    ]
  })
}
