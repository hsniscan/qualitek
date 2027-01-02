/** What is told of a value that waits for the yes of the main company (decision 0034 §7). */
import type { JsonValue } from '@qualitek/definition'
import type { PastField, PastFields } from '../../access/past-fields.ts'
import type { Named, ToldValue } from '../../access/told.ts'
import type { RecordReader } from '../read/load.ts'

/** How `source_ref` of the operation of a yes begins (decide.ts), and of no other one. */
export const YESES = 'proposals:'

export const PROPOSAL_STATUSES = ['open', 'accepted', 'rejected', 'withdrawn'] as const
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number]

/** `partyId`: the company the person works for today, as the scope of the request says; null: none. */
export interface ProposalReader extends RecordReader {
  readonly partyId: string | null
}

/** Those the person may say yes or no to, or those of their own side; without it both. */
export type ProposalSide = 'decide' | 'own'

export interface ProposalsAsked {
  readonly side?: ProposalSide | undefined
  readonly status?: ProposalStatus | undefined
  readonly runId?: string | undefined
  /** For the marks of a page of records. */
  readonly recordIds?: readonly string[] | undefined
  /** As the columns of an upload name it; one that is not there, or not seen, gives nothing. */
  readonly path?: string | undefined
  /** A proposal: only those of its company and its upload (ProposalGroup.like). */
  readonly like?: string | undefined
  /** The last one that was given. */
  readonly after?: string | undefined
}

export interface ToldProposal {
  readonly id: string
  readonly recordId: string
  /** Null: records of the type have no number. */
  readonly recordKey: string | null
  /** As the columns of an upload name it: `day`, `k1.result`. */
  readonly path: string
  readonly status: ProposalStatus
  /** What stood there when it was asked for; null: nothing. */
  readonly before: JsonValue | null
  /** What is asked for; null: that the place be emptied. */
  readonly value: JsonValue | null
  /** What stands there today. */
  readonly now: JsonValue | null
  /** Open, and something else stands there than `before`: it cannot be accepted. */
  readonly isChanged: boolean
  /** The definition of today reads `value` as none: it cannot be accepted, and is no wish to empty the place. */
  readonly isUnreadable: boolean
  /**
   * Open, and the place or one that is decided together with it was written since, by something else than the yes to
   * what the same side asked for (decision 238): it may be accepted still. Of fields the person sees.
   */
  readonly isOvertaken: boolean
  /** Accepted, and the write of it was undone since; it does not wait again. */
  readonly isUndone: boolean
  readonly askedAt: Date
  readonly askedBy: ToldValue | null
  /** The company it was asked for; null: none, or the person is not told of it. */
  readonly party: Named | null
  /** Open, and the record is another company's by now; `party` null: nobody's, or the person is not told whose. */
  readonly moved: { readonly party: Named | null } | null
  /** Null: it was written in the table. `fileName` null: the person is not told what the file is called. */
  readonly upload: { readonly runId: string; readonly fileName: string | null } | null
  readonly decidedAt: Date | null
  readonly decidedBy: ToldValue | null
  readonly note: string | null
  /** Open, and the person may say yes or no to it. What it may run into is not asked. */
  readonly canDecide: boolean
  /** Open, and the person's own: a colleague only sees it. */
  readonly canWithdraw: boolean
}

/** What a place is called and how its values are read, for a page that has no column for it. */
export type ProposalField = Pick<PastField, 'name' | 'type' | 'unit' | 'list'>
/** Of the places this answer speaks of, and of no other. */
export interface ProposalNames {
  /** By `path`. */
  readonly fields: Readonly<Record<string, ProposalField>>
  readonly lists: PastFields['lists']
}

export interface ProposalPage extends ProposalNames {
  /** By the number of their record, those of one record together. */
  readonly proposals: readonly ToldProposal[]
  readonly hasMore: boolean
}

/** What waits for the yes or no of the person, of one company and one upload. */
export interface ProposalGroup {
  /** One of them: `ProposalsAsked.like` gives the others. */
  readonly like: string
  /** As `ToldProposal.party` and `ToldProposal.upload`. */
  readonly party: Named | null
  readonly upload: { readonly runId: string; readonly fileName: string | null } | null
  readonly values: number
  readonly records: number
  /** The places they are for. */
  readonly paths: readonly string[]
  /** When the first and the last of them were asked for. */
  readonly from: Date
  readonly until: Date
}

export interface ProposalGroups extends ProposalNames {
  /** The oldest first. */
  readonly groups: readonly ProposalGroup[]
}

export interface ProposalCounts {
  /** What waits for the yes or no of the person: values, and the records they are of. */
  readonly toDecide: { readonly values: number; readonly records: number }
  /** Of the person and of whoever asked for the same company. */
  readonly own: Readonly<Record<ProposalStatus, number>>
}
