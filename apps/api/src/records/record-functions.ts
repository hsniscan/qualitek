// The record functions a route of the kind `record` or `records` works with (decision 0014 §11): bound
// to the transaction, the person and the definition of one request. Each asks for the grant the gate
// has found, and none hands the transaction on.
import {
  countRecords,
  fieldOptions,
  listRecords,
  readRecord,
  resolveTexts,
  searchRecords,
  type FieldOptions,
  type FoundRecords,
  type ListGrants,
  type ListRefused,
  type ListRequest,
  type OptionsRefused,
  type OptionsRequest,
  type RecordCount,
  type RecordGrant,
  type RecordPage,
  type ResolvedTexts,
  type ResolveRequest,
  type RowsRequest,
  type SearchRequest,
  type SingleRecord,
} from '@qualitek/engine'
import { readStamp } from '../projects/access/view-stamp.ts'
import type { RecordRouteDeps } from '../projects/project-route.ts'

export interface RecordFunctions {
  /** One record with every field the person sees; null when they do not see it or there is none. */
  readonly one: (grant: RecordGrant<'read'>, id: string) => Promise<SingleRecord | null>
  /** A page of the records of the type; with a grant to delete, of those in the bin. */
  readonly list: (grants: ListGrants, request: ListRequest) => Promise<RecordPage | ListRefused>
  /** How many the same filter gives. */
  readonly count: (grants: ListGrants, request: RowsRequest) => Promise<RecordCount | ListRefused>
  /** What a filter by a field can be set to, or the names of what it is set to. */
  readonly options: (
    grant: RecordGrant<'read'>,
    request: OptionsRequest,
  ) => Promise<FieldOptions | OptionsRefused>
  /** What each text somebody typed into the cells of a field is. */
  readonly resolve: (
    grant: RecordGrant<'read'>,
    request: ResolveRequest,
  ) => Promise<ResolvedTexts | OptionsRefused>
  /** The records of all these types with the text in their number. */
  readonly search: (
    grants: readonly RecordGrant<'read'>[],
    request: SearchRequest,
  ) => Promise<FoundRecords>
  /** Of the rights the answer was given with; the definition of a table has the same (decision 0021 §3). */
  readonly stamp: () => Promise<string>
}

export const recordFunctions: RecordRouteDeps<RecordFunctions>['records'] = (
  tx,
  scope,
  { access, models },
) => {
  const reader = { access, models, userId: scope.userId, at: { projectId: scope.projectId } }
  return {
    one: (grant, id) => readRecord(tx, reader, grant, id),
    list: (grants, request) => listRecords(tx, reader, grants, request),
    count: (grants, request) => countRecords(tx, reader, grants, request),
    options: (grant, request) => fieldOptions(tx, reader, grant, request),
    resolve: (grant, request) => resolveTexts(tx, reader, grant, request),
    search: (grants, request) => searchRecords(tx, reader, grants, request),
    stamp: () => readStamp(tx, scope),
  }
}
