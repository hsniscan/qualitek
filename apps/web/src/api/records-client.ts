import { z } from 'zod/mini'
import type { ApiClient } from './api-client.ts'
import {
  cardRecordSchema,
  cardSchema,
  linkedSchema,
  type CardLayout,
  type CardRecord,
  type LinkedAsked,
  type LinkedRecords,
} from './card-schemas.ts'
import type { ApiResult } from './contract.ts'
import { createImportsClient, type ImportsClient } from './imports-client.ts'
import {
  exportIdsSchema,
  exportRowsSchema,
  openedMarksSchema,
  type ExportIds,
  type ExportRows,
  type ExportRowsAsked,
  type OpenedMarks,
  type OpenMarksAsked,
} from './export-schema.ts'
import {
  bindCheckSchema,
  boundSchema,
  type BindAsked,
  type BindCheck,
  type BindSent,
  type Bound,
} from './bind-schema.ts'
import { labelSchema } from './install-client.ts'
import { createProposalsClient, type ProposalsClient } from './proposals-client.ts'
import { whoSchema } from './proposals-schema.ts'
import { described, fieldOption } from './option-schemas.ts'
import { recordFieldErrorSchema } from './record-refusals.ts'
import {
  keyPartSchema,
  numberedParts,
  recordSchema,
  withLists,
  writableSets,
  type ReadRecord,
  type RecordCan,
} from './record-schemas.ts'
import { textGroupsSchema, type TextGroups } from './texts-schema.ts'
import { optionSchema } from './views-client.ts'
import { countingWrites } from './writes-count.ts'

export type { ReadRecord, RecordCan } from './record-schemas.ts'

// A record as the server gives it to this person (decision 0019, section 1). What they may not see is
// not in it. Which fields there are, and what each value is, the definition of the table says
// (decision 0021); here only the form that is the same for every field is written down.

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

const rowSchema = z.object({
  ...numberedParts,
  /** The earlier key the row was found by, in its parts, when today's has not the text that was looked for. */
  oldKey: z.optional(z.array(keyPartSchema)),
})
/** Of the person's rights; the definition of the table has the same (views-client.ts). */
const stamped = { stamp: z.string() }
const pageSchema = z.object({
  ...{ rows: z.array(rowSchema), hasMore: z.boolean(), ...stamped, ...writableSets },
})
export type ListedRecord = Omit<z.infer<typeof rowSchema>, 'can'> & { readonly can?: RecordCan }
export interface RecordPage {
  readonly rows: readonly ListedRecord[]
  readonly hasMore: boolean
  readonly stamp: string
}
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
  options: z.array(fieldOption),
  hasMore: z.boolean(),
  describe: z.optional(described),
  ...stamped,
})
export type FieldOptions = z.infer<typeof optionsSchema>
/**
 * What a filter by a field can be set to, or with `for: 'write'` a cell: those with the text in their
 * name, or the names of some. `with`: the ids the other links of the row point to, by their fields.
 */
export type OptionsAsked = { readonly field: string } & (
  | { readonly for?: 'filter' }
  | { readonly for: 'write'; readonly with?: Readonly<Record<string, string>> }
) &
  ({ readonly search: string } | { readonly ids: readonly string[] })

/** What a text typed or pasted into a cell is; `missing` also when this person does not see the record. */
const resolvedSchema = z.object({
  resolved: z.array(
    z.union([
      z.object({ id: z.string(), gives: z.optional(z.record(z.string(), z.unknown())) }),
      z.object({ missing: z.literal(true) }),
      /** Several are called so: the person chooses. */
      z.object({ many: z.literal(true) }),
      /** The whole number of a record that stands on another ground than `with` says: ISO-1/SP01 beside ISO-2. */
      z.object({ elsewhere: z.literal(true) }),
    ]),
  ),
  ...stamped,
})
/** One for each text, in their order. */
export type ResolvedCells = z.infer<typeof resolvedSchema>
/** At most 1000 texts; `with`: as in OptionsAsked, of the row of the text. */
export interface ResolveAsked {
  readonly field: string
  /** For whom it is asked, as in a write; person_changed: somebody else is signed in now. */
  readonly person?: string
  readonly resolve: readonly {
    readonly text: string
    readonly with?: Readonly<Record<string, string>>
  }[]
}

/** What a number that is not there may have been meant to be; one of the three at most says anything. */
const nearSchema = z.object({
  /** The same number, written in another way. */
  same: z.array(fieldOption),
  /** It looks like none of the numbers around it, and these have the same digits. */
  meant: z.array(fieldOption),
  /** It looks like none of the numbers around it: one of them. */
  like: z.nullable(z.string()),
  describe: z.optional(described),
  ...stamped,
})
export type NearNumbers = z.infer<typeof nearSchema>
/** Asked before a record is opened with the number; `with`: as in OptionsAsked, of the row it was typed into. */
export interface NearAsked {
  readonly field: string
  readonly person: string
  readonly near: { readonly text: string; readonly with: Readonly<Record<string, string>> }
}

const foundSchema = z.object({
  rows: z.array(
    z.object({
      ...{ type: z.string(), id: z.string(), key: z.string() },
      /** As in a list: the earlier number it was found by. */
      oldKey: z.optional(z.array(keyPartSchema)),
    }),
  ),
  hasMore: z.boolean(),
  ...stamped,
})
/** Records of every type with a text in their number, those whose whole number it is first. */
export type FoundNumbers = z.infer<typeof foundSchema>
export interface NumberAsked {
  readonly text: string
  /** At most 50. */
  readonly limit?: number
}

// Writing (decision 0019, section 1). Every request says whom the page takes the person for, and has an
// id of its own: sent again after an answer was lost, it is answered and not done a second time.
interface WriteFrame {
  readonly requestId: string
  readonly person: string
  /** Paths of a view: what the answer shows of the record; without them every field. */
  readonly columns?: readonly string[]
}
export interface RecordCreation extends WriteFrame {
  readonly id: string
  readonly values: object
}
export interface RecordChange extends WriteFrame {
  /** The one the page has: when somebody changed the record since, nothing is written over it. */
  readonly version: number
  readonly changes: object
  /** The page tells what waits for a yes (decision 0034 §7); without it the server refuses such a value. */
  readonly proposes?: boolean
}
/** A doubtful value is right, or that is taken back (decision 0034 §4c). `rule` and `path`: as in the `doubts` of the record. */
export interface DoubtJudgement extends WriteFrame {
  readonly version: number
  readonly rule: string
  readonly path: string
  readonly approved: boolean
}
export interface RecordDeletion extends WriteFrame {
  readonly version: number
}
type RecordWork =
  | { readonly op: 'create'; readonly id: string; readonly values: object }
  | {
      readonly op: 'update'
      readonly id: string
      readonly version: number
      readonly changes: object
    }
  | { readonly op: 'delete'; readonly id: string; readonly version: number }
/** `type`: when it is another one than that of the address. */
export type RecordItem = RecordWork & { readonly type?: string }
export interface RecordBatch extends WriteFrame {
  /** At most 1,000, of all types together. */
  readonly items: readonly RecordItem[]
}

/** What did not keep the record from being written: party_missing, file_missing. */
const warningSchema = z.object({ id: z.string(), code: z.string(), path: z.string() })
const wroteSchema = z.object({
  /** Null: the change changed nothing. */
  operationId: z.nullable(z.string()),
  /** Null: this person does not see the record any more, or it was deleted. */
  record: z.nullable(recordSchema),
  warnings: z.array(warningSchema),
  /** The request was sent before, and this is what became of it. */
  replayed: z.optional(z.literal(true)),
  /** Of a record from the bin: fields a link of which did not come back. */
  notRestored: z.optional(z.array(z.object({ id: z.string(), path: z.string() }))),
  /**
   * Of a request that said `proposes`: values that were not written and wait for a yes (decision 0034 §7). `isNew` false:
   * the same side waited for the same already, and `id` may be a colleague's.
   */
  proposed: z.optional(
    z.array(
      z.object({ id: z.string(), recordId: z.string(), path: z.string(), isNew: z.boolean() }),
    ),
  ),
  /** What waited there is taken back, and nothing is asked for in its place. */
  withdrawn: z.optional(z.array(z.object({ recordId: z.string(), path: z.string() }))),
})
export type WroteRecord = z.infer<typeof wroteSchema>

const versionSchema = z.object({ id: z.string(), version: z.number() })
const skippedSchema = z.object({
  id: z.string(),
  code: z.string(),
  fields: z.array(recordFieldErrorSchema),
  /** key_taken: who has the number, when this person sees it. */
  record: z.optional(z.object({ id: z.string(), key: z.nullable(z.string()) })),
})
const wroteManySchema = z.object({
  operationId: z.nullable(z.string()),
  written: z.array(versionSchema),
  /** Changes that change nothing. */
  unchanged: z.array(versionSchema),
  skipped: z.array(skippedSchema),
  warnings: z.array(warningSchema),
})
const replayedManySchema = z.object({
  operationId: z.string(),
  replayed: z.literal(true),
  /** Those that were written and that this person sees now. */
  records: z.array(z.object(numberedParts)),
  /** The others of the request; why is no longer known, and they may be sent again. */
  notWritten: z.array(z.string()),
  ...writableSets,
})
export type WroteRecords =
  | (z.infer<typeof wroteManySchema> & { readonly replayed?: undefined })
  | {
      readonly operationId: string
      readonly replayed: true
      readonly records: readonly ListedRecord[]
      readonly notWritten: readonly string[]
    }

// The history (decision 0019, section 8). What this person is not told of is not in it, and nothing says that something
// was left out.

const pastChangeSchema = z.object({
  /** As in the list of fields of a role, or @created, @deleted, @assigned_party. */
  path: z.string(),
  /** The item of a group, or the row of a table. */
  item: z.optional(z.string()),
  link: z.optional(z.string()),
  /**
   * A value as the record has it; a link is `{ id, key, position, deleted? }`, a table row `{ position }`, and
   * `{ unshown }` something that was there and cannot be said. Null: nothing was.
   */
  old: z.unknown(),
  new: z.unknown(),
  /** Nobody wrote it: a default, or a link that ended or came back with its record. */
  byEngine: z.boolean(),
  /** Somebody asked for the value, and whoever did the operation said yes to it; null: nobody of the project any more. */
  askedBy: z.optional(z.nullable(whoSchema)),
  /** The values are texts of an upload that did not fit the field; `position`: in which place of a link. */
  text: z.optional(z.literal(true)),
  position: z.optional(z.number()),
  /** Somebody has said that a doubtful value is right, or has taken that back: `new` is true or null. */
  approval: z.optional(z.object({ rule: z.string() })),
})
/** What changes are about: the one with the `path`, the `item` and, where it has one, the position of the value. */
const pastFieldSchema = z.object({
  path: z.string(),
  item: z.optional(z.string()),
  position: z.optional(z.number()),
  name: labelSchema,
  type: z.string(),
  unit: z.optional(z.string()),
  /** One of `lists`. */
  list: z.optional(z.string()),
  /** Of a link: there may be others beside the one that came or went. */
  many: z.optional(z.literal(true)),
})
const historySchema = z.object({
  /** The newest first; one that is longer than the page goes on as the first of the next. */
  operations: z.array(
    z.object({
      operationId: z.string(),
      kind: z.string(),
      /** Null: nobody of the project any more. */
      actor: z.nullable(whoSchema),
      at: z.string(),
      /** It opened the record, also when that itself is on the next page. */
      opened: z.optional(z.literal(true)),
      changes: z.array(pastChangeSchema),
    }),
  ),
  /** Of the changes on this page, and of no other. */
  fields: z.array(pastFieldSchema),
  lists: z.record(z.string(), z.array(optionSchema)),
  /** For `before` of the next page; null: there is nothing older. */
  next: z.nullable(z.string()),
  ...stamped,
})
export type RecordHistory = z.infer<typeof historySchema>
export type PastChange = z.infer<typeof pastChangeSchema>
export type PastField = z.infer<typeof pastFieldSchema>

const operationsSchema = z.object({
  operations: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      actor: z.nullable(whoSchema),
      at: z.string(),
      /** The one it undid; null also when this person is not told of that one, which `kind` 'revert' says. */
      reverts: z.nullable(z.string()),
      /** open, reverted, not_revertible. */
      state: z.string(),
      /** False: this person cannot undo it. True: they may try; every record is asked then. */
      canRevert: z.boolean(),
      /** Of a change of people. */
      detail: z.unknown(),
      /** Records of which this person is told a change. */
      records: z.number(),
    }),
  ),
  next: z.nullable(z.string()),
})
export type OperationPage = z.infer<typeof operationsSchema>

export interface OldestFirst {
  /** At most 200; without it 50. */
  readonly limit?: number
  /** `next` of the page before. */
  readonly before?: string
}

const revertedSchema = z.object({
  /** The undoing, which can be undone as well; null: everything stays as it is. */
  operationId: z.nullable(z.string()),
  reverted: z.number(),
  /** What stays as it is, and why: it was changed since, or does not fit any more. */
  skipped: z.array(
    z.object({
      type: z.string(),
      id: z.string(),
      key: z.nullable(z.string()),
      code: z.string(),
      /** Nothing of the record was undone; `fields` are then the reason for it, those the person sees. */
      whole: z.boolean(),
      /**
       * Without `whole`: what stays for this reason; there may be others. Empty: the work that was given to a company, or
       * with field_gone a field the project has no more.
       */
      fields: z.array(z.object({ path: z.string(), item: z.optional(z.string()) })),
    }),
  ),
  /** The request was sent before; what stayed as it was is no longer known. */
  replayed: z.optional(z.literal(true)),
  /** The one that was asked for, as it is now; null: this person does not see it, or it is in the bin. */
  record: z.optional(z.nullable(recordSchema)),
})
export type RevertedOperation = z.infer<typeof revertedSchema>

export interface Reversal extends Pick<WriteFrame, 'requestId' | 'person'> {
  /** The record that the answer is to show, with the columns of a view. */
  readonly record?: {
    readonly type: string
    readonly id: string
    readonly columns: readonly string[]
  }
}
// The rules of a table and the records that stand (decision 0030, section 5). A type is told by its id; its name comes
// with the table.
const fillsCountSchema = z.union([
  z.object({
    types: z.array(
      z.object({
        type: z.string(),
        /** Records the rules would change. */
        changes: z.number(),
        /** Records with a value somebody has written, which the rules say something else of. */
        kept: z.number(),
        /** Of each rule the records that have a value of it; without those of which none has. */
        used: z.array(z.object({ id: z.string(), records: z.number() })),
      }),
    ),
    /** Of the rules that were counted with: they are put to the records only as long as they are these. */
    seen: z.string(),
  }),
  /** More would change than one operation may write. */
  z.object({ tooMany: z.literal(true), seen: z.string() }),
])
export type FillsCount = z.infer<typeof fillsCountSchema>
const appliedFillsSchema = z.object({
  /** Null: there was nothing left to change. */
  operationId: z.nullable(z.string()),
  types: z.array(z.object({ type: z.string(), changed: z.number() })),
  /** The request was sent before, and this is what it did. */
  replayed: z.optional(z.literal(true)),
})
export type AppliedFills = z.infer<typeof appliedFillsSchema>

/** Every record of a project may be looked at or written: half a minute in a large one (decision 0030, 4b). */
export const LONG_REQUEST_TIMEOUT_MS = 60_000

export interface RecordsClient {
  /** Records from a file (decision 0034). */
  readonly imports: ImportsClient
  /** Values that wait for a yes. */
  readonly proposals: ProposalsClient
  /** The cells whose text does not fit, group by group, the largest first. */
  texts(projectId: string, type: string, signal?: AbortSignal): Promise<ApiResult<TextGroups>>
  /** Which records a text of the list may mean, and on which records it stands. field_read_only: they do not write there. */
  checkBind(projectId: string, type: string, asked: BindAsked): Promise<ApiResult<BindCheck>>
  /**
   * Links one part of those records. target_changed: the record is another one than they have seen, and nothing of the
   * part was written; not_resumable: what the parts before have written was undone meanwhile.
   */
  bindTexts(projectId: string, type: string, asked: BindSent): Promise<ApiResult<Bound>>
  /** Another number whenever this page has written records, or may have: what was read before is older. */
  writes(): number
  /** How many records the rules of a table would change. forbidden: this person puts them to nothing. */
  countFills(projectId: string, table: string, signal?: AbortSignal): Promise<ApiResult<FillsCount>>
  /** One operation. rules_changed: they are not those of `seen` any more; too_many_records: as in the count. */
  applyFills(
    projectId: string,
    table: string,
    asked: Pick<WriteFrame, 'requestId' | 'person'> & { readonly seen: string },
  ): Promise<ApiResult<AppliedFills>>
  /** not_found: this person does not see it, or there is none. */
  record(projectId: string, type: string, id: string): Promise<ApiResult<ReadRecord>>
  /** How the records of a type are laid out on a card. not_found: this person reads none, or there is no such type. */
  card(projectId: string, type: string): Promise<ApiResult<CardLayout>>
  /** `record`, with what a card needs beside it. */
  cardRecord(projectId: string, type: string, id: string): Promise<ApiResult<CardRecord>>
  /** The records that point to one, or what comes after the last that was read of one of their groups. */
  linkedRecords(
    projectId: string,
    type: string,
    id: string,
    asked?: LinkedAsked,
  ): Promise<ApiResult<LinkedRecords>>
  records(projectId: string, type: string, asked: PageAsked): Promise<ApiResult<RecordPage>>
  recordCount(
    projectId: string,
    type: string,
    asked: RowsAsked,
    signal?: AbortSignal,
  ): Promise<ApiResult<RecordCount>>
  /** Which records a file of the table has (decision 0035). unknown_field: they may see it, and not take it out. */
  exportIds(
    projectId: string,
    type: string,
    asked: Pick<PageAsked, 'view' | 'saved' | 'filter' | 'search' | 'sort' | 'columns'>,
    signal?: AbortSignal,
  ): Promise<ApiResult<ExportIds>>
  /** The rows of some of them, as the file has them. */
  exportRows(
    projectId: string,
    type: string,
    asked: ExportRowsAsked,
    signal?: AbortSignal,
  ): Promise<ApiResult<ExportRows>>
  /** What the marks of a file that came back say; the right to upload opens them. */
  exportOpen(
    projectId: string,
    type: string,
    asked: OpenMarksAsked,
    signal?: AbortSignal,
  ): Promise<ApiResult<OpenedMarks>>
  options(projectId: string, type: string, asked: OptionsAsked): Promise<ApiResult<FieldOptions>>
  /** What was typed into cells of the field; refused where the person writes no such field. */
  resolve(projectId: string, type: string, asked: ResolveAsked): Promise<ApiResult<ResolvedCells>>
  /** forbidden: this person opens no such record. */
  near(projectId: string, type: string, asked: NearAsked): Promise<ApiResult<NearNumbers>>
  searchNumbers(projectId: string, asked: NumberAsked): Promise<ApiResult<FoundNumbers>>
  createRecord(
    projectId: string,
    type: string,
    asked: RecordCreation,
  ): Promise<ApiResult<WroteRecord>>
  /** version_conflict: somebody was faster; `recordRefusal.now` is the record as it is. */
  updateRecord(
    projectId: string,
    type: string,
    id: string,
    asked: RecordChange,
  ): Promise<ApiResult<WroteRecord>>
  /** version_conflict: as with a change; doubt_gone: nothing is doubtful there any more. */
  judgeDoubt(
    projectId: string,
    type: string,
    id: string,
    asked: DoubtJudgement,
  ): Promise<ApiResult<WroteRecord>>
  /** Into the bin. record_linked: others point to it. */
  deleteRecord(
    projectId: string,
    type: string,
    id: string,
    asked: RecordDeletion,
  ): Promise<ApiResult<WroteRecord>>
  /** Out of the bin, with the links that ended with it. */
  restoreRecord(
    projectId: string,
    type: string,
    id: string,
    asked: WriteFrame,
  ): Promise<ApiResult<WroteRecord>>
  /** What was changed of the record, the newest first. */
  recordHistory(
    projectId: string,
    type: string,
    id: string,
    asked?: OldestFirst,
  ): Promise<ApiResult<RecordHistory>>
  /** What was done in the project, the newest first. */
  operations(projectId: string, asked?: OldestFirst): Promise<ApiResult<OperationPage>>
  /**
   * Undoes an operation. forbidden: they may not undo all of it, so nothing was; record_linked: it opened a record they
   * may not delete, and another one is linked to it by now; already_reverted: somebody has;
   * not_revertible: it was no operation on records, or one on too many.
   */
  revertOperation(
    projectId: string,
    operationId: string,
    asked: Reversal,
  ): Promise<ApiResult<RevertedOperation>>
  /** One operation; what is wrong with one of them does not stop the others. */
  writeRecords(
    projectId: string,
    type: string,
    asked: RecordBatch,
  ): Promise<ApiResult<WroteRecords>>
}

const segment = encodeURIComponent

const mapped = <T, R>(result: ApiResult<T>, change: (data: T) => R): ApiResult<R> =>
  result.ok ? { ok: true, data: change(result.data) } : result

const pageOf = ({ limit, before }: OldestFirst = {}): string => {
  const asked = new URLSearchParams({
    ...(limit === undefined ? {} : { limit: String(limit) }),
    ...(before === undefined ? {} : { before }),
  }).toString()
  return asked === '' ? '' : `?${asked}`
}

export function createRecordsClient(client: ApiClient): RecordsClient {
  const { api, writes } = countingWrites(client)
  const under = (projectId: string, type: string, ...rest: readonly string[]): string =>
    ['/api/projects', segment(projectId), 'records', ...[type, ...rest].map(segment)].join('/')
  const fillsOf = (projectId: string, table: string): string =>
    `/api/projects/${segment(projectId)}/fills/${segment(table)}`
  const long = { timeoutMs: LONG_REQUEST_TIMEOUT_MS }
  const operationsOf = (projectId: string): string =>
    `/api/projects/${segment(projectId)}/operations`
  return {
    writes,
    imports: createImportsClient(api),
    proposals: createProposalsClient(api),
    countFills: (projectId, table, signal) =>
      api.request('GET', fillsOf(projectId, table), fillsCountSchema, undefined, {
        ...long,
        ...(signal === undefined ? {} : { signal }),
      }),
    applyFills: (projectId, table, asked) =>
      api.request('POST', `${fillsOf(projectId, table)}/apply`, appliedFillsSchema, asked, long),
    recordHistory: (projectId, type, id, asked) =>
      api.request('GET', `${under(projectId, type, id, 'history')}${pageOf(asked)}`, historySchema),
    operations: (projectId, asked) =>
      api.request('GET', `${operationsOf(projectId)}${pageOf(asked)}`, operationsSchema),
    revertOperation: (projectId, operationId, asked) =>
      api.request(
        'POST',
        `${operationsOf(projectId)}/${segment(operationId)}/revert`,
        revertedSchema,
        asked,
        // One record: a write of a cell, which the next ones wait for. Without one, all that the rules have written.
        asked.record === undefined ? long : {},
      ),
    record: (projectId, type, id) => api.request('GET', under(projectId, type, id), recordSchema),
    card: (projectId, type) =>
      api.request('GET', `/api/projects/${segment(projectId)}/cards/${segment(type)}`, cardSchema),
    cardRecord: (projectId, type, id) =>
      api.request('GET', under(projectId, type, id), cardRecordSchema),
    linkedRecords: (projectId, type, id, asked) => {
      const page = asked === undefined ? '' : `?${new URLSearchParams({ ...asked }).toString()}`
      return api.request('GET', `${under(projectId, type, id, 'linked')}${page}`, linkedSchema)
    },
    records: async (projectId, type, asked) =>
      mapped(
        await api.request('POST', under(projectId, type, 'query'), pageSchema, asked),
        ({ rows, writableSets: sets, ...page }) => ({ ...page, rows: withLists(rows, sets) }),
      ),
    texts: (projectId, type, signal) =>
      api.request(
        ...(['GET', under(projectId, type, 'texts'), textGroupsSchema, undefined] as const),
        signal && { signal },
      ),
    checkBind: (projectId, type, asked) =>
      api.request('POST', `${under(projectId, type)}/texts/bind/check`, bindCheckSchema, asked),
    bindTexts: (projectId, type, asked) =>
      api.request('POST', `${under(projectId, type)}/texts/bind`, boundSchema, asked, long),
    recordCount: (projectId, type, asked, signal) =>
      api.request(
        ...(['POST', under(projectId, type, 'count'), countSchema, asked] as const),
        signal && { signal },
      ),
    exportIds: (projectId, type, asked, signal) =>
      api.request('POST', under(projectId, type, 'export'), exportIdsSchema, asked, {
        ...long,
        ...(signal === undefined ? {} : { signal }),
      }),
    exportRows: (projectId, type, asked, signal) =>
      api.request('POST', under(projectId, type, 'export', 'rows'), exportRowsSchema, asked, {
        ...long,
        ...(signal === undefined ? {} : { signal }),
      }),
    exportOpen: (projectId, type, asked, signal) =>
      api.request('POST', under(projectId, type, 'export', 'open'), openedMarksSchema, asked, {
        ...long,
        ...(signal === undefined ? {} : { signal }),
      }),
    options: (projectId, type, asked) =>
      api.request('POST', under(projectId, type, 'options'), optionsSchema, {
        for: 'filter',
        ...asked,
      }),
    resolve: (projectId, type, asked) =>
      api.request('POST', under(projectId, type, 'options'), resolvedSchema, {
        for: 'write',
        ...asked,
      }),
    near: (projectId, type, asked) =>
      api.request('POST', under(projectId, type, 'options'), nearSchema, {
        for: 'write',
        ...asked,
      }),
    searchNumbers: (projectId, asked) =>
      api.request('POST', `/api/projects/${segment(projectId)}/record-search`, foundSchema, asked),
    createRecord: (projectId, type, asked) =>
      api.request('POST', under(projectId, type, 'create'), wroteSchema, asked),
    updateRecord: (projectId, type, id, asked) =>
      api.request('POST', under(projectId, type, id, 'update'), wroteSchema, asked),
    judgeDoubt: (projectId, type, id, asked) =>
      api.request('POST', under(projectId, type, id, 'doubt'), wroteSchema, asked),
    deleteRecord: (projectId, type, id, asked) =>
      api.request('POST', under(projectId, type, id, 'delete'), wroteSchema, asked),
    restoreRecord: (projectId, type, id, asked) =>
      api.request('POST', under(projectId, type, id, 'restore'), wroteSchema, asked),
    writeRecords: async (projectId, type, asked) => {
      const answer = z.union([replayedManySchema, wroteManySchema])
      const result = await api.request('POST', under(projectId, type, 'batch'), answer, asked)
      return mapped(result, (data): WroteRecords => {
        if (!('replayed' in data)) return data
        const { records, writableSets: sets, ...rest } = data
        return { ...rest, records: withLists(records, sets) }
      })
    },
  }
}
