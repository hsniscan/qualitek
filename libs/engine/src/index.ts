/**
 * @qualitek/engine: the engine library: the access layer, the change of roles (decision 0014) and the first of the
 * records (İş 5).
 */
export * from './access/index.ts'
export * from './roles/index.ts'
export { readChange, writeChange } from './records/model/change-path.ts'
export type { ChangeColumns, ChangePlace } from './records/model/change-path.ts'
export { foldKey } from './records/model/fold.ts'
export { creatingParty, findPartyMismatches, writePartyColumns } from './records/party-columns.ts'
export type { PartyMismatch } from './records/party-columns.ts'

export const LIBRARY_NAME = '@qualitek/engine'
