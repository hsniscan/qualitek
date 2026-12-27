/**
 * Changes of a table by the people of a project (decision 0031): from what somebody asks for to the patch, the patch
 * back, what it does, and why it is refused. Pure, like the change of roles beside it.
 */
export {
  COLUMN_TYPES,
  COLUMN_UNITS,
  MAX_COLUMN_LABEL,
  MAX_DECIMALS,
  parseNewColumn,
} from './column.ts'
export type { AddColumn, NewColumn } from './column.ts'
export type { ColumnEffect, NamedRole } from './effect.ts'
export { isOutsideRole } from './outside-role.ts'
export { columnPlaces } from './places.ts'
export type { ColumnPlace } from './places.ts'
export type { TakenIn } from './names.ts'
export { isOutdated } from './finish.ts'
export { designColumns } from './own-columns.ts'
export type { DesignColumn, FixedName } from './own-columns.ts'
export { MAX_COLUMNS, planAddColumn } from './plan.ts'
export type { ColumnPlan } from './plan.ts'
export { columnFacts, parseColumnName, planRenameColumn } from './rename.ts'
export type { ColumnFacts, OwnColumn, RenameColumn, RenameEffect, RenamePlan } from './rename.ts'
export type { Refused as TableRefused, TableRefusal, TableRefusalCode } from './refusal.ts'
