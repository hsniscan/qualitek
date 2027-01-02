/**
 * Changes of a table by the people of a project (decision 0031): from what somebody asks for to the patch, the patch
 * back, what it does, and why it is refused. Pure, like the change of roles beside it.
 */
export {
  COLUMN_TYPES,
  COLUMN_UNITS,
  MAX_COLUMN_LABEL,
  MAX_DECIMALS,
  MAX_OPTIONS,
  MIN_OPTIONS,
  parseGroupField,
  parseNewColumn,
} from './column.ts'
export type { AddColumn, ColumnRight, NewColumn, OpenColumn, WithoutPlace } from './column.ts'
export { choiceLists } from './choice-lists.ts'
export type { ChoiceList } from './choice-lists.ts'
export type { ColumnEffect, NamedRole, OutsideRole } from './effect.ts'
export { checkOpened } from './open.ts'
export { isOutsideRole } from './outside-role.ts'
export { columnPlaces } from './places.ts'
export type { ColumnPlace } from './places.ts'
export type { TakenIn } from './names.ts'
export { isOutdated } from './finish.ts'
export { designColumns } from './own-columns.ts'
export type { DesignColumn, FixedName } from './own-columns.ts'
export { MAX_COLUMNS, planAddColumn } from './plan.ts'
export type { ColumnPlan, NewIds } from './plan.ts'
export { columnFacts, parseColumnName, planRenameColumn } from './rename.ts'
export type { ColumnFacts, RenameColumn, RenameEffect, RenamePlan } from './rename.ts'
export type { OwnColumn } from './own-columns.ts'
export { neededColumns, planArrange, tableLayout } from './arrange.ts'
export type {
  ArrangeColumns,
  ArrangeEffect,
  ArrangePlan,
  LayoutColumn,
  MovedColumn,
  NamedColumn,
  TableLayout,
} from './arrange.ts'
export { planArchiveColumn, planArchiveColumns } from './archive.ts'
export type { ArchiveManyPlan, ArchivePlan } from './archive.ts'
export {
  MAX_ADDED,
  OUTSIDE_GROUPS,
  newColumnsFacts,
  parseNewColumns,
  planAddColumns,
} from './many.ts'
export type {
  AddColumns,
  ColumnProblem,
  ColumnsEffect,
  ColumnsPlan,
  ColumnsRefused,
  ColumnStep,
  OpenableGroup,
  OutsideGroup,
} from './many.ts'
export { archivedColumns, archivedCount, columnLabel } from './archived-columns.ts'
export type { ArchivedColumn, ArchivedColumns } from './archived-columns.ts'
export { planRestoreColumn } from './restore.ts'
export type { RestoreColumn, RestorePlan } from './restore.ts'
export type { StandingEffect } from './standing-effect.ts'
export { roleSeesField } from './field-seen.ts'
export type { RemovalKind } from './field-places.ts'
export { groupFacts, isGroupOpen, planAddGroupField } from './group-field.ts'
export type {
  AddGroupField,
  GroupFacts,
  GroupFieldEffect,
  GroupFieldPlan,
  GroupOf,
} from './group-field.ts'
export { MAX_PLACES, placeFacts, planEditPlaces } from './slot-places.ts'
export type { EditPlaces, PlaceFact, PlaceFacts, PlacesEffect, PlacesPlan } from './slot-places.ts'
export { lookedUpFields, optionFields } from './option-fields.ts'
export type { OptionField } from './option-fields.ts'
export { MAX_LISTED, optionFacts, planEditOptions } from './options.ts'
export type {
  EditOptions,
  OptionFact,
  OptionFacts,
  OptionsEffect,
  OptionsPlan,
  RuleTable,
} from './options.ts'
export type {
  NotClosable,
  NotRemovable,
  PlaceNotRemovable,
  Refused as TableRefused,
  RemovalPlace,
  TableRefusal,
  TableRefusalCode,
} from './refusal.ts'
