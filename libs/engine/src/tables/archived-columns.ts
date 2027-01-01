/**
 * The columns that were taken away from the records of a table, as the page lists them to bring one back (decision 0031,
 * "6b-2'nin tarifi", Adım 6): what follows from the definition. When each went, and in how many records it has a value, the
 * database knows.
 */
import type { ArchivedField, JsonObject } from '@qualitek/definition'
import { get, str } from '@qualitek/definition/json'
import { labelOf } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import { compileAccess } from '../access/index.ts'
import type { CompiledAccess } from '../access/types.ts'
import { archivedIn, sameAddress } from './archived.ts'
import { columnLists } from './column-lists.ts'
import { takenBeside, takenIn } from './names.ts'
import type { FieldOf } from './names.ts'
import { inlineTable } from './places.ts'
import { broughtBack } from './restore.ts'

export interface ArchivedColumn {
  readonly field: string
  readonly label: Label
  readonly type: string
  readonly isLoaded?: true
  readonly unit?: string
  /** Another column goes by its name by now: it comes back under another one. */
  readonly isNameTaken: boolean
}
export interface ArchivedColumns {
  /** The type whose records have their values. */
  readonly recordType: string
  readonly columns: readonly ArchivedColumn[]
}

/** What the field is called, among the fields, in its group ('sides.heat') or in the archive. */
export function columnLabel(definition: JsonObject, { type, field }: FieldOf): Label {
  const [group = '', part] = field.split('.')
  const def = get(get(definition, 'record_types'), type)
  if (part !== undefined)
    return labelOf(get(get(get(get(def, 'field_groups'), group), 'fields'), part))
  const live = get(def, 'fields')
  const archived = get(archivedIn(definition, type) as unknown as JsonObject, field)
  return labelOf(get(live, field) ?? get(archived, 'field'))
}

/** How many columns were taken away from the records of the table; those of every table of these records. */
export const archivedCount = (
  definition: JsonObject,
  view: string,
  compiled: CompiledAccess,
): number => {
  const table = inlineTable(compiled, view)
  return table === null ? 0 : Object.keys(archivedIn(definition, table.recordType)).length
}

/** What planRestoreColumn asks of the name, without all else it does: that takes a fifth of a second for each. */
function isTaken(
  definition: JsonObject,
  compiled: CompiledAccess,
  at: FieldOf,
  { archived, view }: { readonly archived: ArchivedField; readonly view: string },
): boolean {
  const asked = { label: labelOf(archived.field as unknown as JsonObject), view }
  if (takenIn(definition, compiled, { ...asked, type: at.type }) !== null) return true
  // Tables of other records that showed it past a link: which do again is seen once it is back.
  const lists = columnLists(definition)
  const isBeyond = archived.places.some((place) =>
    lists.some((list) => list.type !== at.type && sameAddress(list.at, place.at)),
  )
  if (!isBeyond) return false
  const back = broughtBack(definition, at, archived).definition
  return takenBeside(back, compileAccess(back), at, asked) !== null
}

/** In the order of the archive. Null: as `not_found` of planRestoreColumn. */
export function archivedColumns(
  definition: JsonObject,
  view: string,
  compiled: CompiledAccess = compileAccess(definition),
): ArchivedColumns | null {
  const table = inlineTable(compiled, view)
  if (table === null) return null
  const { recordType } = table
  const columns = Object.entries(archivedIn(definition, recordType)).map(([field, archived]) => {
    const def = archived.field as unknown as JsonObject
    const unit = str(get(def, 'unit'))
    return {
      ...{ field, label: labelOf(def), type: str(get(def, 'type')) ?? '' },
      ...(unit === undefined ? {} : { unit }),
      ...(get(def, 'importable') === true ? { isLoaded: true as const } : {}),
      isNameTaken: isTaken(definition, compiled, { type: recordType, field }, { archived, view }),
    }
  })
  return { recordType, columns }
}
