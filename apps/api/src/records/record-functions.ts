// The record functions a route of the kind `record` or `records` works with (decision 0014 §11): bound
// to the transaction, the person and the definition of one request. Each asks for the grant the gate
// has found, and none hands the transaction on.
import {
  checkBind,
  countFills,
  countProposals,
  countRecords,
  exportRows,
  fieldOptions,
  groupProposals,
  IMPORT_LIMITS,
  listIds,
  listProposals,
  listRecords,
  nearNumbers,
  readCardRecord,
  readHistory,
  readLinked,
  resolveTexts,
  searchRecords,
  seenPaths,
  textGroups,
  writtenByFile,
  type AgainAsked,
  type BindAsked,
  type BindChecked,
  type CardRecord,
  type ExportAsked,
  type ExportRowsAsked,
  type ListedIds,
  type ReadForExport,
  type SeenPaths,
  type FieldOptions,
  type FillsCount,
  type FoundRecords,
  tellOperationPage,
  type HistoryPage,
  type LinkedGroup,
  type LinkedPage,
  type ListGrants,
  type ListRefused,
  type ListRequest,
  type NearNumbers,
  type NearRequest,
  type OperationPage,
  type OptionsRefused,
  type OptionsRequest,
  type RecordCount,
  type ProposalCounts,
  type ProposalGroups,
  type ProposalPage,
  type ProposalsAsked,
  type RecordGrant,
  type RecordHistory,
  type RecordPage,
  type ResolvedTexts,
  type ResolveRequest,
  type RowsRequest,
  type SearchRequest,
  type TextGroups,
  type ToldPage,
} from '@qualitek/engine'
import { readStamp } from '../projects/access/view-stamp.ts'
import type { RecordRouteDeps } from '../projects/project-route.ts'

export interface RecordFunctions {
  /**
   * One record with every field the person sees, and which of them say nothing on it; null when they do not see it or
   * there is none.
   */
  readonly one: (grant: RecordGrant<'read'>, id: string) => Promise<CardRecord | null>
  /** The records that point to it, link by link; null as above. With a page the rest of one link. */
  readonly linked: (
    grant: RecordGrant<'read'>,
    id: string,
    page?: LinkedPage,
  ) => Promise<readonly LinkedGroup[] | 'unknown_page' | null>
  /** A page of the records of the type; with a grant to delete, of those in the bin. */
  readonly list: (grants: ListGrants, request: ListRequest) => Promise<RecordPage | ListRefused>
  /** All of the list at once, of what the person may export; at most as many as a file brings back. */
  readonly exportIds: (
    grant: RecordGrant<'export'>,
    request: ExportAsked,
  ) => Promise<ListedIds | ListRefused>
  readonly exportRows: (
    grant: RecordGrant<'export'>,
    asked: ExportRowsAsked,
  ) => Promise<{ readonly ok: true; readonly rows: readonly ReadForExport[] } | ListRefused>
  /** Which of these values of these records the person sees whole. */
  readonly seenPaths: (
    grant: RecordGrant<'read'>,
    asked: { readonly ids: readonly string[]; readonly paths: readonly string[] },
  ) => Promise<SeenPaths>
  /** Which places an upload of the same file has changed since it was taken out, or waits for; null: it was not uploaded before. */
  readonly writtenByFile: (asked: AgainAsked) => Promise<readonly (readonly number[])[] | null>
  /** How many the same filter gives. */
  readonly count: (grants: ListGrants, request: RowsRequest) => Promise<RecordCount | ListRefused>
  /** The texts that do not fit their fields, group by group. */
  readonly texts: (grant: RecordGrant<'read'>) => Promise<TextGroups>
  /** Which records a text may be linked to, and on which it stands. */
  /** What waits for a yes, and what became of it (decision 0034 §7); null: what it is to go on from is not there. */
  readonly proposals: (
    grant: RecordGrant<'read'>,
    asked: ProposalsAsked,
  ) => Promise<ProposalPage | null>
  readonly proposalGroups: (grant: RecordGrant<'read'>) => Promise<ProposalGroups>
  readonly countProposals: (grant: RecordGrant<'read'>) => Promise<ProposalCounts>
  readonly checkBind: (asked: BindAsked) => Promise<BindChecked | OptionsRefused>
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
  /** What a number that is not there may have been meant to be, for whoever may open a record with it. */
  readonly near: (
    grant: RecordGrant<'read'>,
    request: NearRequest,
  ) => Promise<NearNumbers | OptionsRefused>
  /** The records of all these types with the text in their number. */
  readonly search: (
    grants: readonly RecordGrant<'read'>[],
    request: SearchRequest,
  ) => Promise<FoundRecords>
  /** What was changed of the record, of what the person is told; null: they do not see it or there is none. */
  readonly history: (
    grant: RecordGrant<'read'>,
    id: string,
    page: HistoryPage,
  ) => Promise<RecordHistory | 'unknown_page' | null>
  /** Those the person is told of; on people only with the level the gate has found. */
  readonly operations: (page: OperationPage) => Promise<ToldPage>
  /** How many records that stand the rules of a table would change; null: not for this person. */
  readonly countFills: (table: string) => Promise<FillsCount | null>
  /** Of the rights the answer was given with; the definition of a table has the same (decision 0021 §3). */
  readonly stamp: () => Promise<string>
}

export const recordFunctions: RecordRouteDeps<RecordFunctions>['records'] = (
  tx,
  scope,
  { access, models },
) => {
  const reader = { access, models, userId: scope.userId, at: { projectId: scope.projectId } }
  const asker = { ...reader, partyId: scope.partyId }
  const at = { accountId: scope.accountId, projectId: scope.projectId }
  const writer = { ...asker, at }
  return {
    one: (grant, id) => readCardRecord(tx, reader, grant, id),
    linked: (grant, id, page) => readLinked(tx, reader, grant, id, page),
    list: (grants, request) => listRecords(tx, reader, grants, request),
    count: (grants, request) => countRecords(tx, reader, grants, request),
    exportIds: (grant, request) => listIds(tx, reader, grant, request, IMPORT_LIMITS.fileRows),
    exportRows: (grant, asked) => exportRows(tx, reader, grant, asked),
    seenPaths: (grant, asked) => seenPaths(tx, reader, grant, asked),
    writtenByFile: (asked) => writtenByFile(tx, writer, asked),
    texts: (grant) => textGroups(tx, reader, grant),
    proposals: (grant, asked) => listProposals(tx, asker, grant, asked),
    proposalGroups: (grant) => groupProposals(tx, asker, grant),
    countProposals: (grant) => countProposals(tx, asker, grant),
    checkBind: (asked) => checkBind(tx, reader, asked),
    options: (grant, request) => fieldOptions(tx, reader, grant, request),
    resolve: (grant, request) => resolveTexts(tx, reader, grant, request),
    near: (grant, request) => nearNumbers(tx, reader, grant, request),
    search: (grants, request) => searchRecords(tx, reader, grants, request),
    history: (grant, id, page) => readHistory(tx, reader, grant, id, page),
    operations: (page) => tellOperationPage(tx, reader, access.people, page),
    countFills: (table) => {
      const { accountId, projectId, definitionVersionId } = scope
      // the rights were worked out from a definition, so there is one
      if (definitionVersionId === null) throw new Error('records: no definition')
      const at = { accountId, projectId }
      return countFills(tx, { access, models, at, definitionVersionId }, table)
    },
    stamp: () => readStamp(tx, scope),
  }
}
