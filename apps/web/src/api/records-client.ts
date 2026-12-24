import { z } from 'zod/mini'
import type { ApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import { labelSchema } from './install-client.ts'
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
import { optionSchema } from './views-client.ts'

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
  options: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      /** By the paths in `describe`; one without a value is not there. */
      values: z.optional(z.record(z.string(), z.unknown())),
      /** A company: with it as the owner others see the record too. */
      shares: z.optional(z.literal(true)),
    }),
  ),
  hasMore: z.boolean(),
  /** What stands beside the number, to tell two of them apart. */
  describe: z.optional(
    z.object({
      columns: z.array(
        z.object({
          path: z.string(),
          label: labelSchema,
          type: z.string(),
          unit: z.optional(z.string()),
          list: z.optional(z.string()),
        }),
      ),
      lists: z.record(z.string(), z.array(optionSchema)),
    }),
  ),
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

/** What a text names: `label` is what it is called today; `old`: the text is a number it had before. */
const namedSchema = z.object({
  ...{ id: z.string(), label: z.string() },
  old: z.optional(z.literal(true)),
})
/** What a text typed or pasted into a cell is; `missing` also when this person does not see the record. */
const resolvedSchema = z.object({
  resolved: z.array(
    z.union([
      namedSchema,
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
  readonly resolve: readonly {
    readonly text: string
    readonly with?: Readonly<Record<string, string>>
  }[]
}

const matchParts = {
  /** Not one of them, but numbers that may mean the same record; at most five. */
  near: z.array(
    z.object({
      ...{ id: z.string(), key: z.string() },
      /** spelling: written a little otherwise. empty: an optional part of the number stands in one of the two alone. */
      why: z.enum(['spelling', 'empty']),
    }),
  ),
}
/** The field of the number that is meant; left out: the record itself. `links`: those of the row that were found. */
const notMatched = { part: z.optional(z.string()), links: z.record(z.string(), namedSchema) }
const matchedSchema = z.object({
  /** One for each row, in their order; two rows may be the same record. */
  matches: z.array(
    z.union([
      /** `old`: it was found by a number that it, or what it stands on, had before. */
      z.object({ ...matchParts, id: z.string(), old: z.optional(z.literal(true)) }),
      z.object({
        ...{ ...matchParts, ...notMatched, many: z.literal(true) },
        old: z.optional(z.literal(true)),
      }),
      /** Also when this person does not see it. elsewhere: the part does not fit the rest of the row. */
      z.object({
        ...{ ...matchParts, ...notMatched, missing: z.literal(true) },
        elsewhere: z.optional(z.literal(true)),
      }),
    ]),
  ),
  /** Each once: those that were found, and the near one of a row that has only one. */
  rows: z.array(z.object(numberedParts)),
  ...{ ...writableSets, ...stamped },
})
export type MatchedRow = z.infer<typeof matchedSchema>['matches'][number]
export interface MatchedRows {
  readonly matches: readonly MatchedRow[]
  readonly rows: readonly ListedRecord[]
  readonly stamp: string
}
export interface MatchAsked {
  /** Whom the page takes the person for. */
  readonly person: string
  /** Fields of the number of the type; an optional one may be left out. */
  readonly fields: readonly string[]
  /** At most 1,000, each with one text for each field; a date, an amount and an option as they are stored. */
  readonly rows: readonly (readonly string[])[]
  /** Paths of a view. */
  readonly columns?: readonly string[]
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

/** A person or a party, or that it was somebody of another company. */
const whoSchema = z.union([
  z.object({ id: z.string(), name: z.string() }),
  z.object({ other: z.literal(true) }),
])
const pastChangeSchema = z.object({
  /** As in the list of fields of a role, or @created, @deleted, @assigned_party. */
  path: z.string(),
  /** The item of a group, or the row of a table. */
  item: z.optional(z.string()),
  link: z.optional(z.string()),
  /** A value as the record has it; a link is `{ id, key, position, deleted? }`, a table row `{ position }`. */
  old: z.unknown(),
  new: z.unknown(),
  /** Nobody wrote it: a default, or a link that ended or came back with its record. */
  byEngine: z.boolean(),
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
      changes: z.array(pastChangeSchema),
    }),
  ),
  /** For `before` of the next page; null: there is nothing older. */
  next: z.nullable(z.string()),
})
export type RecordHistory = z.infer<typeof historySchema>
export type PastChange = z.infer<typeof pastChangeSchema>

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
})
export type RevertedOperation = z.infer<typeof revertedSchema>

export interface RecordsClient {
  /** not_found: this person does not see it, or there is none. */
  record(projectId: string, type: string, id: string): Promise<ApiResult<ReadRecord>>
  records(projectId: string, type: string, asked: PageAsked): Promise<ApiResult<RecordPage>>
  recordCount(projectId: string, type: string, asked: RowsAsked): Promise<ApiResult<RecordCount>>
  options(projectId: string, type: string, asked: OptionsAsked): Promise<ApiResult<FieldOptions>>
  /** What was typed into cells of the field; refused where the person writes no such field. */
  resolve(projectId: string, type: string, asked: ResolveAsked): Promise<ApiResult<ResolvedCells>>
  /** The records of pasted rows, by their numbers. person_changed: another tab has signed in as somebody else. */
  match(projectId: string, type: string, asked: MatchAsked): Promise<ApiResult<MatchedRows>>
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
   * Undoes an operation. forbidden: they may not undo all of it, so nothing was; already_reverted: somebody has;
   * not_revertible: it was no operation on records, or one on too many.
   */
  revertOperation(
    projectId: string,
    operationId: string,
    asked: Pick<WriteFrame, 'requestId' | 'person'>,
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

export function createRecordsClient(api: ApiClient): RecordsClient {
  const under = (projectId: string, type: string, ...rest: readonly string[]): string =>
    ['/api/projects', segment(projectId), 'records', ...[type, ...rest].map(segment)].join('/')
  const operationsOf = (projectId: string): string =>
    `/api/projects/${segment(projectId)}/operations`
  return {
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
      ),
    record: (projectId, type, id) => api.request('GET', under(projectId, type, id), recordSchema),
    records: async (projectId, type, asked) =>
      mapped(
        await api.request('POST', under(projectId, type, 'query'), pageSchema, asked),
        ({ rows, writableSets: sets, ...page }) => ({ ...page, rows: withLists(rows, sets) }),
      ),
    recordCount: (projectId, type, asked) =>
      api.request('POST', under(projectId, type, 'count'), countSchema, asked),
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
    match: async (projectId, type, asked) =>
      mapped(
        await api.request('POST', under(projectId, type, 'match'), matchedSchema, asked),
        ({ rows, writableSets: sets, ...matched }) => ({ ...matched, rows: withLists(rows, sets) }),
      ),
    searchNumbers: (projectId, asked) =>
      api.request('POST', `/api/projects/${segment(projectId)}/record-search`, foundSchema, asked),
    createRecord: (projectId, type, asked) =>
      api.request('POST', under(projectId, type, 'create'), wroteSchema, asked),
    updateRecord: (projectId, type, id, asked) =>
      api.request('POST', under(projectId, type, id, 'update'), wroteSchema, asked),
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
