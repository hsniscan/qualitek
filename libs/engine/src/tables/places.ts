/**
 * Where a column can be added to a table (decision 0031 §3): to the right of one of the things its own list of columns
 * names. A group is one of them; what other modules have added to the table is none.
 */
import { jsonEqual } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, get, isString, str } from '@qualitek/definition/json'
import { compileAccess } from '../access/index.ts'
import { labelOf } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { CompiledTable } from '../access/view-compile.ts'

export interface ColumnPlace {
  /** What a request names it by: the column as the view writes it; 'group:<id>' for a group that opens folded. */
  readonly after: string
  readonly label: Label
}

export const placeOf = (column: JsonValue): string =>
  isString(column) ? column : `group:${str(get(column, 'group')) ?? ''}`

/** The table as it is compiled; null: there is none, or nothing is typed into its cells. */
export function inlineTable(compiled: CompiledAccess, view: string): CompiledTable | null {
  const table = compiled.tables.get(view)
  return table?.edit === 'inline' ? table : null
}

export function labelAt(
  definition: JsonObject,
  { recordType, columns }: CompiledTable,
  at: string,
): Label {
  const [head, group = '', item] = at.split(':')
  if (head !== 'group') {
    const column = columns.find(({ path }) => path === at)
    if (column === undefined) return {}
    const { name, longName } = column
    // a field past a place goes by the name of the place, and so does the place
    const isShared = columns.filter((one) => jsonEqual(one.name, name)).length > 1
    return isShared ? longName : name
  }
  if (item !== undefined)
    return columns.find(({ top }) => top?.id === `${group}.${item}`)?.top?.label ?? {}
  const type = get(get(definition, 'record_types'), recordType)
  return labelOf(get(get(type, 'field_groups'), group))
}

export function placesOf(definition: JsonObject, table: CompiledTable): readonly ColumnPlace[] {
  const listed = arr(get(get(get(definition, 'views'), table.id), 'columns')).map(placeOf)
  return (
    [...new Set(listed)]
      .map((after) => ({ after, label: labelAt(definition, table, after) }))
      // one that names what is not there is drawn nowhere
      .filter(({ label }) => Object.keys(label).length > 0)
  )
}

/** From the left. Null: as `not_found` of planAddColumn. */
export function columnPlaces(
  definition: JsonObject,
  view: string,
  compiled: CompiledAccess = compileAccess(definition),
): readonly ColumnPlace[] | null {
  const table = inlineTable(compiled, view)
  return table === null ? null : placesOf(definition, table)
}
