/**
 * The access layer (decision 0014): the one place that decides who may see and do what in a project. Pure: it reads
 * the definition and the project scope and knows neither the database nor HTTP. The SQL of the row filter is added
 * beside it (part 4-3a).
 */
export type { Changes } from './changes.ts'
export { compileAccess } from './compile.ts'
export { checkCreate } from './create.ts'
export type { CreateCheck } from './create.ts'
export { askRecord, effectiveAccess } from './effective.ts'
export type { Grant, GrantAction, RecordGrant, ReferenceGrant, SeeAction } from './grant.ts'
export { createProjector } from './project.ts'
export type {
  LinkCell,
  LinkedRecord,
  LinkedRow,
  ProjectedRecord,
  Projector,
  RecordRow,
  RowValues,
} from './project.ts'
export { queryPath } from './query.ts'
export type { QueryStep } from './query.ts'
export type { FieldRefusal, FieldRefusalCode, Refusal } from './refusal.ts'
export { roleNeedsParty } from './role.ts'
export { rowMarks } from './row-marks.ts'
export type { OpenedWay, PermitMark, RowMarks } from './row-marks.ts'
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
export { checkRecordAction, checkUpdate } from './write.ts'
export type { RecordParties, WriteCheck, WriteTarget } from './write.ts'
