import type { ApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import {
  acceptedSchema,
  proposalCountsSchema,
  proposalGroupsSchema,
  proposalPageSchema,
  rejectedSchema,
  withdrawnSchema,
  type Accepted,
  type AcceptSent,
  type ProposalCounts,
  type ProposalGroups,
  type ProposalPage,
  type ProposalsAsked,
  type Rejected,
  type RejectSent,
  type Withdrawn,
} from './proposals-schema.ts'

/** Many records are written at once: as long as the other requests of that kind (records-client.ts). */
const LONG_MS = 60_000

/** Values that wait for the yes of the main company (decision 0034 §7). */
export interface ProposalsClient {
  /** At most 200 at once. not_found: what `after` or `like` names is not there for this person. */
  list(projectId: string, type: string, asked: ProposalsAsked): Promise<ApiResult<ProposalPage>>
  count(projectId: string, type: string, signal?: AbortSignal): Promise<ApiResult<ProposalCounts>>
  /** What waits for this person, by the company and the upload it comes from. */
  groups(projectId: string, type: string): Promise<ApiResult<ProposalGroups>>
  /** One part, of at most 2,000 values and 400 records. */
  accept(projectId: string, type: string, asked: AcceptSent): Promise<ApiResult<Accepted>>
  /** At most 2,000; the records stay as they are. */
  reject(projectId: string, type: string, asked: RejectSent): Promise<ApiResult<Rejected>>
  /** The person's own, at most 400. */
  withdraw(
    projectId: string,
    type: string,
    asked: Omit<AcceptSent, 'requestId'>,
  ): Promise<ApiResult<Withdrawn>>
}

export function createProposalsClient(api: ApiClient): ProposalsClient {
  const at = (projectId: string, type: string, what: string): string =>
    `/api/projects/${encodeURIComponent(projectId)}/records/${encodeURIComponent(type)}/proposals/${what}`
  const long = { timeoutMs: LONG_MS }
  return {
    list: (projectId, type, asked) =>
      api.request('POST', at(projectId, type, 'list'), proposalPageSchema, asked),
    count: (projectId, type, signal) =>
      api.request(
        ...(['GET', at(projectId, type, 'count'), proposalCountsSchema, undefined] as const),
        signal && { signal },
      ),
    groups: (projectId, type) =>
      api.request('GET', at(projectId, type, 'groups'), proposalGroupsSchema),
    accept: (projectId, type, asked) =>
      api.request('POST', at(projectId, type, 'accept'), acceptedSchema, asked, long),
    reject: (projectId, type, asked) =>
      api.request('POST', at(projectId, type, 'reject'), rejectedSchema, asked, long),
    withdraw: (projectId, type, asked) =>
      api.request('POST', at(projectId, type, 'withdraw'), withdrawnSchema, asked),
  }
}
