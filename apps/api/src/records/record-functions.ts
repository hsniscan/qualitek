// The record functions a route of the kind `record` or `records` works with (decision 0014 §11): bound
// to the transaction, the person and the definition of one request. Each asks for the grant the gate
// has found, and none hands the transaction on.
import { readRecord, type RecordGrant, type SingleRecord } from '@qualitek/engine'
import type { RecordRouteDeps } from '../projects/project-route.ts'

export interface RecordFunctions {
  /** One record with every field the person sees; null when they do not see it or there is none. */
  readonly one: (grant: RecordGrant<'read'>, id: string) => Promise<SingleRecord | null>
}

export const recordFunctions: RecordRouteDeps<RecordFunctions>['records'] = (
  tx,
  scope,
  { access, models },
) => {
  const reader = { access, models, userId: scope.userId, at: { projectId: scope.projectId } }
  return { one: (grant, id) => readRecord(tx, reader, grant, id) }
}
