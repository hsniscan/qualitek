/**
 * @qualitek/engine: the engine library: the access layer, the change of roles (decision 0014) and the first of the
 * records (İş 5).
 */
export * from './access/index.ts'
export { RUNS } from './access/readiness.ts'
export type { Runs } from './access/readiness.ts'
export { ANSWER_FORM, UNFILTERED, UNSORTED, viewDefinition } from './access/view-definition.ts'
export type { OfferedTable, ViewColumn, ViewDefinition } from './access/view-definition.ts'
export * from './roles/index.ts'
export * from './records/model/index.ts'
export { creatingParty, findPartyMismatches, writePartyColumns } from './records/party-columns.ts'
export type { PartyMismatch } from './records/party-columns.ts'

export const LIBRARY_NAME = '@qualitek/engine'
