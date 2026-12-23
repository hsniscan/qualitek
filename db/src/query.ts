// `@qualitek/db/query`: the query layer for the API and, later, libs/engine (decision 0011 §4).
// Kysely itself is a dependency of this package only; what callers need of it is re-exported here.
export { sql } from 'kysely'
export type { Kysely, RawBuilder, Selectable, Transaction } from 'kysely'
export * from './kysely.ts'
export * from './scope.ts'
export {
  ProjectBusyError,
  RestartScope,
  rowLocksOf,
  type ProjectWait,
  type RestartReason,
  type RowLocks,
} from './project-turn.ts'
