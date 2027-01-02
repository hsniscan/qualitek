// The bodies of the list and of its number (decision 0019 §1): their form and how much they may ask
// for. Whether a field may be asked for, and what a filter says, only the engine knows: it answers
// with a code of its own (outcomes.ts).
import {
  EXPORT_LIMITS,
  isStorable,
  LIMITS,
  type ExportAsked,
  type ExportRowsAsked,
  type ListRequest,
  type NearRequest,
  type OpenMarks,
  type OptionsRequest,
  type ResolveRequest,
  type SearchRequest,
} from '@qualitek/engine'
import { z } from 'zod'
import type { Validated } from '../projects/project-route.ts'

export const LIST_LIMITS = {
  columns: 200,
  sort: 3,
  limit: 200,
  offset: 1_000_000,
  /** Characters of a path and of what is looked for; more than any of them has. */
  path: 1000,
  search: 1000,
  /** Of an id, as the schema writes it. */
  view: 64,
  /** Of a box one chooses from: more are found by a part of their name. */
  options: 50,
  /** Other links of a row; no record stands on so many. */
  with: 20,
  /** Texts of cells that are turned into records in one request: a column of a sheet that is pasted. */
  resolve: 1000,
  /** Of what stands in a cell of a file: a cell holds no more. */
  fileMark: 32_767,
  mark: 1000,
  /** Of the search of every type. */
  found: 50,
} as const
/** What a page asks for without saying how many. */
const USUAL_LIMIT = 100
const USUAL_FOUND = 20

export interface CountInput {
  readonly filter?: unknown
  readonly search?: string | undefined
  /** The table the rows are for (decision 0021 §3). */
  readonly view?: string | undefined
  /** One of its ready filters. */
  readonly saved?: string | undefined
  /** The records in the bin instead. */
  readonly deleted: boolean
}
export type ListInput = ListRequest & CountInput
/** `person`: for whom the page asks (decision 0024 §4), as every write says it; what was typed is theirs. */
export type ResolveInput = ResolveRequest & { readonly person?: string | undefined }
/** The same of a number that is not there: what it may have been meant to be (decision 0024 §10.4). */
export type NearInput = NearRequest & { readonly person?: string | undefined }
/** A list to choose from, or what somebody has typed. */
export type OptionsInput = OptionsRequest | ResolveInput | NearInput

const path = z.string().max(LIST_LIMITS.path)
const wholeNumber = (min: number, max: number): z.ZodNumber => z.number().int().min(min).max(max)

// a text the database cannot hold stands in no number, and asking it would be an error there
const search = z.string().max(LIST_LIMITS.search).refine(isStorable)

const ROWS = {
  filter: z.unknown().optional(),
  search: search.optional(),
  view: z.string().max(LIST_LIMITS.view).optional(),
  saved: z.string().max(LIST_LIMITS.view).optional(),
}
const COUNTED = { ...ROWS, deleted: z.boolean().default(false) }
// Strict: a mistyped `filter` would otherwise give every record, and nobody would see that it did.
const countSchema = z.strictObject(COUNTED)
const LISTED = {
  columns: z.array(path).max(LIST_LIMITS.columns).default([]),
  sort: z
    .array(z.strictObject({ field: path, desc: z.boolean().optional() }))
    .max(LIST_LIMITS.sort)
    .default([]),
}
const listSchema = z.strictObject({
  ...COUNTED,
  ...LISTED,
  offset: wholeNumber(0, LIST_LIMITS.offset).default(0),
  limit: wholeNumber(1, LIST_LIMITS.limit).default(USUAL_LIMIT),
})

const exportSchema = z.strictObject({ ...ROWS, ...LISTED })
const exportRowsSchema = z.strictObject({
  ids: z.array(z.uuid()).min(1).max(EXPORT_LIMITS.rows),
  columns: z.array(path).max(EXPORT_LIMITS.columns),
})
/** What is no mark is not refused: it gets the answer of one that is not known. */
const openSchema = z.strictObject({
  fileMark: z.string().max(LIST_LIMITS.fileMark),
  marks: z.array(z.string().max(LIST_LIMITS.mark)).min(1).max(EXPORT_LIMITS.marks),
})

/** What the other links of a row point to, by their fields. */
const row = z
  .record(z.string().max(LIST_LIMITS.view), z.uuid())
  .refine((links) => Object.keys(links).length <= LIST_LIMITS.with)
/** Only of a cell: a filter keeps what was chosen from its list. */
const TYPED = { field: path, for: z.literal('write'), person: z.uuid().optional() }
const typed = z.strictObject({ text: search, with: row.optional() })
const resolveSchema = z.strictObject({
  ...TYPED,
  resolve: z.array(typed).min(1).max(LIST_LIMITS.resolve),
})
const nearSchema = z.strictObject({ ...TYPED, near: typed })
const searchSchema = z.strictObject({
  text: search,
  limit: wholeNumber(1, LIST_LIMITS.found).default(USUAL_FOUND),
})

/**
 * `for`: what may be written into a field is another question than what a filter can ask, so it is asked for by name.
 * A list or the names of some, not both; the rest of the row (`with`) says something only of what is written.
 */
const optionsSchema = z
  .strictObject({
    field: path,
    for: z.enum(['filter', 'write']),
    search: search.optional(),
    ids: z.array(z.uuid()).min(1).max(LIMITS.filter.list).optional(),
    with: row.optional(),
    limit: wholeNumber(1, LIST_LIMITS.options).default(LIST_LIMITS.options),
  })
  .refine(({ search: text, ids }) => text === undefined || ids === undefined, { path: ['ids'] })
  .refine(({ for: asked, with: links }) => asked === 'write' || links === undefined, {
    path: ['with'],
  })

/** `T` has no word about what is wrong but the name of the part; a part nobody knows has none. */
function validate<T>(schema: z.ZodType<T>, body: unknown): Validated<T> {
  const parsed = schema.safeParse(body, { reportInput: false })
  if (parsed.success) return { ok: true, value: parsed.data }
  const parts = parsed.error.issues.map((issue) => String(issue.path[0] ?? 'body'))
  return {
    ok: false,
    fields: [...new Set(parts)].map((field) => ({ field, rule: 'invalid' })),
  }
}

export const validateCount = (body: Record<string, unknown>): Validated<CountInput> =>
  validate(countSchema, body)
export function validateOptions(body: Record<string, unknown>): Validated<OptionsInput> {
  if ('resolve' in body) return validate<OptionsInput>(resolveSchema, body)
  return validate<OptionsInput>('near' in body ? nearSchema : optionsSchema, body)
}
export const validateSearch = (body: Record<string, unknown>): Validated<SearchRequest> =>
  validate(searchSchema, body)
export const validateExport = (body: Record<string, unknown>): Validated<ExportAsked> =>
  validate(exportSchema, body)
export const validateExportRows = (body: Record<string, unknown>): Validated<ExportRowsAsked> =>
  validate(exportRowsSchema, body)
export const validateOpen = (body: Record<string, unknown>): Validated<OpenMarks> =>
  validate(openSchema, body)
export const validateList = (body: Record<string, unknown>): Validated<ListInput> =>
  validate(listSchema, body)
