import { z } from 'zod/mini'
import { labelSchema } from './install-client.ts'
import { optionSchema } from './views-client.ts'

// Values that wait for the yes of the main company (decision 0034 §7; its contract, rules 16 to 18).

const named = z.object({ id: z.string(), name: z.string() })
/** A person, or that it was somebody of another company. */
export const whoSchema = z.union([named, z.object({ other: z.literal(true) })])
const uploadSchema = z.nullable(z.object({ runId: z.string(), fileName: z.nullable(z.string()) }))
const stamped = { stamp: z.string() }

const proposalFieldSchema = z.object({
  /** Wherever it stands by itself: with the name of its group. */
  name: labelSchema,
  type: z.string(),
  unit: z.optional(z.string()),
  /** One of `lists`. */
  list: z.optional(z.string()),
})
export type ProposalField = z.infer<typeof proposalFieldSchema>
/** What the places of this answer are called, by `path`: the table on the page need not have a column for them. */
const names = {
  fields: z.record(z.string(), proposalFieldSchema),
  lists: z.record(z.string(), z.array(optionSchema)),
}

export const PROPOSAL_STATUSES = ['open', 'accepted', 'rejected', 'withdrawn'] as const
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number]

const proposalSchema = z.object({
  id: z.string(),
  recordId: z.string(),
  /** Null: records of the type have no number. */
  recordKey: z.nullable(z.string()),
  /** As the columns of a table name it. */
  path: z.string(),
  status: z.enum(PROPOSAL_STATUSES),
  /** What stood there when it was asked for, what is asked for, and what stands there today; null: nothing. */
  ...{ before: z.unknown(), value: z.unknown(), now: z.unknown() },
  /** Neither of the two can be accepted. */
  ...{ isChanged: z.boolean(), isUnreadable: z.boolean() },
  /** A value that is decided together with it was written since (decision 238): only a warning. */
  isOvertaken: z.boolean(),
  /** Accepted, and that was undone since. */
  isUndone: z.boolean(),
  askedAt: z.string(),
  askedBy: z.nullable(whoSchema),
  /** Null: no company, or the person is not told which. */
  party: z.nullable(named),
  /** The record is another company's by now. */
  moved: z.nullable(z.object({ party: z.nullable(named) })),
  /** Null: it was written in the table. */
  upload: uploadSchema,
  decidedAt: z.nullable(z.string()),
  decidedBy: z.nullable(whoSchema),
  note: z.nullable(z.string()),
  canDecide: z.boolean(),
  /** Of a colleague it is false. */
  canWithdraw: z.boolean(),
})
export type Proposal = z.infer<typeof proposalSchema>

export const proposalPageSchema = z.object({
  /** By the number of their record, those of one record together. */
  proposals: z.array(proposalSchema),
  hasMore: z.boolean(),
  ...names,
  ...stamped,
})
export type ProposalPage = z.infer<typeof proposalPageSchema>

const proposalGroupSchema = z.object({
  /** One of them: a list that is asked with it gives the others. */
  like: z.string(),
  party: z.nullable(named),
  upload: uploadSchema,
  values: z.number(),
  records: z.number(),
  paths: z.array(z.string()),
  from: z.string(),
  until: z.string(),
})
export type ProposalGroup = z.infer<typeof proposalGroupSchema>
export const proposalGroupsSchema = z.object({
  groups: z.array(proposalGroupSchema),
  ...names,
  ...stamped,
})
export type ProposalGroups = z.infer<typeof proposalGroupsSchema>

export const proposalCountsSchema = z.object({
  /** What waits for the yes or no of this person. */
  toDecide: z.object({ values: z.number(), records: z.number() }),
  /** Of the person and of their colleagues. */
  own: z.object({
    ...{ open: z.number(), accepted: z.number(), rejected: z.number(), withdrawn: z.number() },
  }),
  ...stamped,
})
export type ProposalCounts = z.infer<typeof proposalCountsSchema>

const skipped = z.array(z.object({ id: z.string(), code: z.string() }))
export const acceptedSchema = z.object({
  /** Null: no part has written anything yet. */
  operationId: z.nullable(z.string()),
  written: z.array(z.string()),
  /** There was nothing to write, or the person has said yes to it before. */
  already: z.array(z.string()),
  skipped,
})
export type Accepted = z.infer<typeof acceptedSchema>
export const rejectedSchema = z.object({ rejected: z.array(z.string()), skipped })
export type Rejected = z.infer<typeof rejectedSchema>
export const withdrawnSchema = z.object({ withdrawn: z.array(z.string()), skipped })
export type Withdrawn = z.infer<typeof withdrawnSchema>

export interface ProposalsAsked {
  /** Those the person may decide, or those of their own side; left out: both. */
  readonly side?: 'decide' | 'own'
  readonly status: ProposalStatus
  /** At most 200. */
  readonly recordIds?: readonly string[]
  readonly path?: string
  readonly like?: string
  /** The last one of the page before. */
  readonly after?: string
}
export interface AcceptSent {
  /** The same in every part of one operation. */
  readonly requestId: string
  readonly person: string
  readonly ids: readonly string[]
}
export interface RejectSent extends Omit<AcceptSent, 'requestId'> {
  /** At most 500 letters. */
  readonly note?: string
}
