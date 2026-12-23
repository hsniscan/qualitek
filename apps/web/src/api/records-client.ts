import { z } from 'zod/mini'
import type { ApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'

// A record as the server gives it to this person (decision 0019, section 1). What they may not see is
// not in it. Which fields there are, and what each value is, the definition of the table says
// (decision 0021); here only the form that is the same for every field is written down.

/** The values of a record by field. A group: item, then field. See the types below for the others. */
const valuesSchema = z.record(z.string(), z.unknown())

/** A person or a party. Of somebody from another company nothing is said but that. */
export type Who = { readonly id: string; readonly name: string } | { readonly other: true }

/** A linked record. */
export interface RecordLink {
  /** The link itself: whoever takes it away names it by this. */
  readonly link: string
  /** The number of its place, from 0, when the link has places. */
  readonly slot?: number
  readonly id: string
  /** Null: records of its type have no key. */
  readonly key: string | null
  /** The key without what the row shows already. */
  readonly label: string | null
  readonly through?: Readonly<Record<string, unknown>>
  /** Fields of the linked record: of a column such as 'iso.revision'. */
  readonly values?: Readonly<Record<string, unknown>>
}

/** The value of a link. */
export interface RecordCell {
  readonly items: readonly RecordLink[]
  /** There are linked records this person may not see. */
  readonly hasHidden: boolean
  /** There are links to records that were deleted; said only to those who see all of the type. */
  readonly hasDeleted?: true
  /** Of a link with places: those that are taken, though nothing of what stands there is shown. */
  readonly hiddenSlots?: readonly number[]
}

/** The value of a table: its rows by their keys. */
export interface RecordTableRow {
  readonly row: string
  readonly values: Readonly<Record<string, unknown>>
}

const recordSchema = z.object({
  id: z.string(),
  version: z.number(),
  /** Null: records of the type have no key. */
  key: z.nullable(z.string()),
  values: valuesSchema,
  /** Fields closed on this record only, because records of others are in them too. */
  closed: z.array(z.string()),
  /**
   * The keys it had before, the newest first, each in its parts. A part may be a company that is not
   * told: the page writes that in its own language.
   */
  previousKeys: z.optional(
    z.array(z.array(z.union([z.string(), z.object({ other: z.literal(true) })]))),
  ),
})
export type ReadRecord = z.infer<typeof recordSchema>

export interface RecordsClient {
  /** not_found: this person does not see it, or there is none. */
  record(projectId: string, type: string, id: string): Promise<ApiResult<ReadRecord>>
}

const segment = encodeURIComponent

export function createRecordsClient(api: ApiClient): RecordsClient {
  return {
    record: (projectId, type, id) =>
      api.request(
        'GET',
        `/api/projects/${segment(projectId)}/records/${segment(type)}/${segment(id)}`,
        recordSchema,
      ),
  }
}
