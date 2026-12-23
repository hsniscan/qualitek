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

const keyPartSchema = z.union([z.string(), z.object({ other: z.literal(true) })])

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
  previousKeys: z.optional(z.array(z.array(keyPartSchema))),
})
export type ReadRecord = z.infer<typeof recordSchema>

const rowSchema = z.object({
  ...recordSchema.shape,
  /** The earlier key the row was found by, in its parts, when today's has not the text that was looked for. */
  oldKey: z.optional(z.array(keyPartSchema)),
})
/** Of the person's rights; the definition of the table has the same (views-client.ts). */
const stamped = { stamp: z.string() }
const pageSchema = z.object({ rows: z.array(rowSchema), hasMore: z.boolean(), ...stamped })
export type ListedRecord = z.infer<typeof rowSchema>
export type RecordPage = z.infer<typeof pageSchema>
const countSchema = z.object({ count: z.number(), ...stamped })
export type RecordCount = z.infer<typeof countSchema>

/** Which records: all the person sees, unless a filter or a part of the number says less. */
export interface RowsAsked {
  /** The table they are for: the server filters them as it always does. */
  readonly view?: string
  /** One of its ready filters. */
  readonly saved?: string
  /** Conditions as a view writes them, with constants for values. */
  readonly filter?: object
  readonly search?: string
  /** The records in the bin instead. */
  readonly deleted?: boolean
}
export interface PageAsked extends RowsAsked {
  /** Paths of a view. */
  readonly columns?: readonly string[]
  readonly sort?: readonly { readonly field: string; readonly desc?: boolean }[]
  readonly offset?: number
  /** At most 200. */
  readonly limit?: number
}

const optionsSchema = z.object({
  options: z.array(z.object({ id: z.string(), label: z.string() })),
  hasMore: z.boolean(),
  ...stamped,
})
export type FieldOptions = z.infer<typeof optionsSchema>
/** What a filter by a field can be set to: those with the text in their name, or the names of some. */
export type OptionsAsked = { readonly field: string } & (
  { readonly search: string } | { readonly ids: readonly string[] }
)

/** One new record; the ids are made by the page, so that a second try is not a second record. */
export interface RecordAsked {
  readonly requestId: string
  /** On whose behalf: a page left open by somebody else writes nothing. */
  readonly person: string
  readonly id: string
  readonly values: object
  /** What the answer shows of it: paths of a view. */
  readonly columns: readonly string[]
}
/** Null: it was saved and this person does not see it. */
const createdSchema = z.object({ record: z.nullable(recordSchema) })
export type CreatedRecord = z.infer<typeof createdSchema>

export interface RecordsClient {
  /** not_found: this person does not see it, or there is none. */
  record(projectId: string, type: string, id: string): Promise<ApiResult<ReadRecord>>
  records(projectId: string, type: string, asked: PageAsked): Promise<ApiResult<RecordPage>>
  recordCount(projectId: string, type: string, asked: RowsAsked): Promise<ApiResult<RecordCount>>
  options(projectId: string, type: string, asked: OptionsAsked): Promise<ApiResult<FieldOptions>>
  createRecord(
    projectId: string,
    type: string,
    asked: RecordAsked,
  ): Promise<ApiResult<CreatedRecord>>
}

const segment = encodeURIComponent

export function createRecordsClient(api: ApiClient): RecordsClient {
  const under = (projectId: string, type: string, rest: string): string =>
    `/api/projects/${segment(projectId)}/records/${segment(type)}/${segment(rest)}`
  return {
    record: (projectId, type, id) => api.request('GET', under(projectId, type, id), recordSchema),
    records: (projectId, type, asked) =>
      api.request('POST', under(projectId, type, 'query'), pageSchema, asked),
    recordCount: (projectId, type, asked) =>
      api.request('POST', under(projectId, type, 'count'), countSchema, asked),
    options: (projectId, type, asked) =>
      api.request('POST', under(projectId, type, 'options'), optionsSchema, {
        ...asked,
        for: 'filter',
      }),
    createRecord: (projectId, type, asked) =>
      api.request('POST', under(projectId, type, 'create'), createdSchema, asked),
  }
}
