/**
 * What an added column does, for the page that is read before it is saved (decision 0031 §5): the part that follows from
 * the definition. Read from the roles as they are afterwards, not from what was meant. Whether it ends the undoing of the
 * installation only the database knows.
 */
import type { JsonObject } from '@qualitek/definition'
import { entries, get } from '@qualitek/definition/json'
import { compileAccess } from '../access/index.ts'
import { labelOf } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import type { CompiledTable } from '../access/view-compile.ts'

export interface NamedRole {
  readonly role: string
  readonly label: Label
}

export interface ColumnEffect {
  readonly table: Label
  /** What it stands to the right of. */
  readonly after: Label
  /** Of the roles that read these records, by what becomes of the column. Whoever writes it sees it too. */
  readonly sees: readonly NamedRole[]
  readonly writes: readonly NamedRole[]
  readonly hidden: readonly NamedRole[]
  /** Rules read the rows of this table: they do not look at the new column. */
  readonly isRuleTable: boolean
}

export function columnEffect(
  definition: JsonObject,
  {
    table,
    after,
    field,
  }: { readonly table: CompiledTable; readonly after: Label; readonly field: string },
): ColumnEffect {
  const { roles } = compileAccess(definition)
  const readers = entries(get(definition, 'roles')).flatMap(([role, def]) => {
    const record = roles.get(role)?.records.get(table.recordType)
    if (record?.hasModule !== true || !record.actions.has('read')) return []
    const sees = record.visible.has(field)
    const writes =
      record.writable.has(field) && (record.actions.has('update') || record.actions.has('create'))
    return [{ role: { role, label: labelOf(def) }, sees, writes }]
  })
  const those = (is: (one: (typeof readers)[number]) => boolean): readonly NamedRole[] =>
    readers.filter(is).map(({ role }) => role)
  return {
    table: table.label,
    after,
    sees: those(({ sees }) => sees),
    writes: those(({ writes }) => writes),
    hidden: those(({ sees }) => !sees),
    isRuleTable: table.appliesTo !== null,
  }
}
