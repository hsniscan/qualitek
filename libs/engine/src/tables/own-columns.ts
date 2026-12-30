/**
 * The columns of a table as the page lists them to change one (decision 0031, "6b-2'nin tarifi"), and which of them are a
 * plain field of the table's own records: only the name of such a one can be changed here.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { arr, get, has, isString, strings } from '@qualitek/definition/json'
import type { Label } from '../access/column-names.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { CompiledTable, TableColumn } from '../access/view-compile.ts'
import { entryName } from '../access/view-columns.ts'
import { isGroupOpen } from './group-field.ts'
import type { FieldOf } from './names.ts'
import { inlineTable, inTableOrder, labelAt } from './places.ts'
import { invalid, refused } from './refusal.ts'
import type { Refused } from './refusal.ts'

/**
 * Why the name of a column cannot be changed here: it is the heading over several columns; the same field stands in
 * several columns, once for each place of a link or item of a group; it is of a linked record; or the program keeps it,
 * and no field of the definition does.
 */
export type FixedName = 'heading' | 'repeated' | 'linked' | 'program'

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
  /** With a null field, and only there. */
  readonly why?: FixedName
  /** Of a column that shows a field of a linked record: the table in which it is renamed, the first one of the menu. */
  readonly of?: Label
  /** Of a place of a link of its own records: the field, whose places are changed together (planEditPlaces). */
  readonly places?: string
  /** Of the heading of a group: whether a field can be added to it (planAddGroupField). */
  readonly group?: { readonly id: string; readonly isOpen: boolean }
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

/** Of a column that is a place of a link of the table's own records: the field. */
export function slotField({ recordType }: CompiledTable, { steps }: TableColumn): string | null {
  const [step, ...beyond] = steps
  const isIt = step?.type === recordType && step.index !== null && beyond.length === 0
  return isIt ? step.path : null
}

function whyFixed(place: string, column: TableColumn | undefined): FixedName {
  if (column === undefined || place.startsWith('group:')) return 'heading'
  // past a link first: how often it stands in the linked record says nothing here
  if (column.steps.length > 1) return 'linked'
  const last = column.steps.at(-1)
  const isRepeated = column.place !== null || last?.item != null || last?.index != null
  return isRepeated ? 'repeated' : 'program'
}

/** From the left, in the order everybody finds the table in. Null: as `not_found` of planAddColumn. */
export function designColumns(
  definition: JsonObject,
  view: string,
  compiled: CompiledAccess,
): readonly DesignColumn[] | null {
  const table = inlineTable(compiled, view)
  if (table === null) return null
  const own = ownColumns(definition, table)
  // those of the menu, in its order
  const tables = [...compiled.tables.values()].filter(({ edit }) => edit === 'inline')
  const renamedIn = ({ type, field }: { type: string; field: string }): Label | undefined =>
    tables.find((one) => one.recordType === type && ownColumns(definition, one).includes(field))
      ?.label
  const places = [...listed(definition, table).map(entryName), ...added(definition, table)]
  return inTableOrder(table, [...new Set(places)]).flatMap((place): readonly DesignColumn[] => {
    const label = labelAt(definition, table, place)
    // one that names what is not there is drawn nowhere
    if (Object.keys(label).length === 0) return []
    const column = table.columns.find(({ path }) => path === place)
    if (!own.includes(place)) {
      const linked = column === undefined ? null : linkedField(column)
      const of = linked === null ? undefined : renamedIn(linked)
      const why = whyFixed(place, column)
      const slots = column === undefined ? null : slotField(table, column)
      const [head, group] = place.split(':')
      return [
        {
          ...{ field: null, place, label, why },
          ...(of === undefined ? {} : { of }),
          ...(slots === null ? {} : { places: slots }),
          ...(head !== 'group' || group === undefined
            ? {}
            : { group: { id: group, isOpen: isGroupOpen(definition, table.recordType, group) } }),
        },
      ]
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

export interface OwnColumn {
  readonly view: string
  readonly field: string
}

interface Found {
  readonly ok: true
  readonly at: FieldOf
  readonly def: JsonValue | undefined
}
/** The field, when it is a column of the table by itself. */
export function ownColumn(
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
