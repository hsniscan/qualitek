/**
 * What an added column does, for the page that is read before it is saved (decision 0031 §5): the part that follows from
 * the definition. Read from the roles as they are afterwards, not from what was meant. Whether it ends the undoing of the
 * installation only the database knows.
 */
import type { JsonObject } from '@qualitek/definition'
import { entries, get } from '@qualitek/definition/json'
import { labelOf } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import type { CompiledAccess } from '../access/types.ts'
import type { CompiledTable } from '../access/view-compile.ts'
import type { RoleScope } from '../roles/diff.ts'
import type { ColumnRight } from './column.ts'
import type { FieldOf } from './names.ts'
import { isOutsideRole } from './outside-role.ts'

export interface NamedRole {
  readonly role: string
  readonly label: Label
}

/** A role outside the house that reads the records. */
export interface OutsideRole extends NamedRole {
  /** On which records: a right on a column opens no other. */
  readonly reach: RoleScope
  /** What the person who adds the column can give it. */
  readonly may: readonly ColumnRight[]
  readonly gets: ColumnRight | 'nothing'
}

/** Who gets a field that is added, and what reads the table. */
export interface AddedEffect {
  readonly table: Label
  /** Of the roles that read these records, by what becomes of the column. Whoever writes it sees it too. */
  readonly sees: readonly NamedRole[]
  readonly writes: readonly NamedRole[]
  readonly hidden: readonly NamedRole[]
  /** Those of the three lists that are not of the house, one by one. */
  readonly outside: readonly OutsideRole[]
  /** Rules read the rows of this table: they do not look at the new column. */
  readonly isRuleTable: boolean
}
export interface ColumnEffect extends AddedEffect {
  /** What it stands to the right of. */
  readonly after: Label
}

export interface Reader {
  readonly role: NamedRole
  readonly sees: boolean
  readonly writes: boolean
}

/** The roles that read the records of a field, and what the field is to each of them. */
export const readersOf = (
  definition: JsonObject,
  { roles }: CompiledAccess,
  { type, field }: FieldOf,
): readonly Reader[] =>
  entries(get(definition, 'roles')).flatMap(([role, def]) => {
    const record = roles.get(role)?.records.get(type)
    if (record?.hasModule !== true || !record.actions.has('read')) return []
    const sees = record.visible.has(field)
    const writes =
      record.writable.has(field) && (record.actions.has('update') || record.actions.has('create'))
    return [{ role: { role, label: labelOf(def) }, sees, writes }]
  })

interface Added {
  readonly table: CompiledTable
  /** As the lists of the roles name it: of one in a group with the group. */
  readonly field: string
  readonly compiled: CompiledAccess
  /** What the person can give a role (mayOpen). */
  readonly mayOf: (role: string) => readonly ColumnRight[]
}

/** `definition`: with the column; `compiled` is of it. */
export function addedEffect(
  definition: JsonObject,
  { table, field, compiled, mayOf }: Added,
): AddedEffect {
  const readers = readersOf(definition, compiled, { type: table.recordType, field })
  const those = (is: (one: Reader) => boolean): readonly NamedRole[] =>
    readers.filter(is).map(({ role }) => role)
  const outside = readers.flatMap(({ role: named, sees, writes }): readonly OutsideRole[] => {
    const role = get(get(definition, 'roles'), named.role)
    if (!isOutsideRole(role)) return []
    const reach = get(role, 'party_scope') as RoleScope
    const gets = writes ? 'write' : sees ? 'see' : 'nothing'
    return [{ ...named, reach, may: mayOf(named.role), gets }]
  })
  return {
    table: table.label,
    sees: those(({ sees }) => sees),
    writes: those(({ writes }) => writes),
    hidden: those(({ sees }) => !sees),
    outside,
    isRuleTable: table.appliesTo !== null,
  }
}
