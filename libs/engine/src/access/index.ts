/**
 * The access layer (decision 0014): the one place that decides who may see and do what in a project. The decision is
 * pure: it reads the definition and the project scope and knows neither the database nor HTTP. The row filter beside it
 * (row-filter.ts, linked-values.ts, change-filter.ts, operation-list.ts) turns the decision into SQL and is the only place that does.
 */
// what makes a NameablePerson and what reads its id stay inside (actor.ts)
export type { Actor, NameablePerson, OtherPerson } from './actor.ts'
export { assignmentFilter, recordParties } from './assignments.ts'
export type { PartyFilter } from './assignments.ts'
export { changerNames } from './changer-names.ts'
export type { Changes } from './changes.ts'
export { changeFilter } from './change-filter.ts'
export type { ChangeFilter } from './change-filter.ts'
export { compileAccess } from './compile.ts'
export { checkCreate } from './create.ts'
export type { CreateCheck } from './create.ts'
export { askRecord, effectiveAccess } from './effective.ts'
export type { Grant, GrantAction, RecordGrant, ReferenceGrant, SeeAction } from './grant.ts'
export { listOperations } from './operation-list.ts'
export type {
  ListedOperation,
  OperationPage,
  OperationState,
  OperationViewer,
} from './operation-list.ts'
export { menuOf } from './menu.ts'
export type { Menu, MenuDiscipline, MenuModule, MenuView } from './menu.ts'
// a raw row and what projects it stay inside: whoever reads records gets what records/read gives (decision 0019 §7)
export type { LinkCell, LinkedRecord, RowValues } from './project.ts'
export { queryPath } from './query.ts'
export type { QueryStep } from './query.ts'
export type { FieldRefusal, FieldRefusalCode, Refusal } from './refusal.ts'
export { readGrants } from './read-grants.ts'
export { roleNeedsParty } from './role.ts'
export { valueQuery } from './linked-values.ts'
export type { FieldStep, RecordStore, TextValue, ValueQuery } from './linked-values.ts'
export { rowFilter } from './row-filter.ts'
export type { MarkColumn, RowFilter } from './row-filter.ts'
// what makes them stays inside: marks and parties come from a column with a stamp (stamped.ts), never by hand
export type { OpenedWay, PermitMark, RowMarks } from './row-marks.ts'
export type { RecordParties, RowParties, WriteAction } from './row-parties.ts'
export type { RowCan } from './row-rights.ts'
export { rowViews } from './row-view.ts'
export type { RowView } from './row-view.ts'
export { RECORD_ACTIONS } from './types.ts'
export type {
  Access,
  AccessPerson,
  AccessProblem,
  CompiledAccess,
  DefinitionLevel,
  Holder,
  IgnoredRole,
  LinkStep,
  PeopleLevel,
  Permit,
  Reach,
  RecordAction,
  Way,
  Whole,
} from './types.ts'
export {
  checkAssign,
  checkEndAssignment,
  checkRecordAction,
  checkStep,
  checkUpdate,
  writablePaths,
} from './write.ts'
export type { WriteCheck, WriteTarget } from './write.ts'
