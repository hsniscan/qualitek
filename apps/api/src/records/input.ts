// The bodies of the list and of its number (decision 0019 §1): their form and how much they may ask
// for. Whether a field may be asked for, and what a filter says, only the engine knows: it answers
// with a code of its own (outcomes.ts).
import { isStorable, type ListRequest } from '@qualitek/engine'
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
} as const
/** What a page asks for without saying how many. */
const USUAL_LIMIT = 100

export interface CountInput {
  readonly filter?: unknown
  readonly search?: string | undefined
  /** The table the rows are for (decision 0021 §3). */
  readonly view?: string | undefined
  /** The records in the bin instead. */
  readonly deleted: boolean
}
export type ListInput = ListRequest & CountInput

const path = z.string().max(LIST_LIMITS.path)
const wholeNumber = (min: number, max: number): z.ZodNumber => z.number().int().min(min).max(max)

const COUNTED = {
  filter: z.unknown().optional(),
  // a text the database cannot hold stands in no number, and asking it would be an error there
  search: z.string().max(LIST_LIMITS.search).refine(isStorable).optional(),
  view: z.string().max(LIST_LIMITS.view).optional(),
  deleted: z.boolean().default(false),
}
// Strict: a mistyped `filter` would otherwise give every record, and nobody would see that it did.
const countSchema = z.strictObject(COUNTED)
const listSchema = z.strictObject({
  ...COUNTED,
  columns: z.array(path).max(LIST_LIMITS.columns).default([]),
  sort: z
    .array(z.strictObject({ field: path, desc: z.boolean().optional() }))
    .max(LIST_LIMITS.sort)
    .default([]),
  offset: wholeNumber(0, LIST_LIMITS.offset).default(0),
  limit: wholeNumber(1, LIST_LIMITS.limit).default(USUAL_LIMIT),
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
export const validateList = (body: Record<string, unknown>): Validated<ListInput> =>
  validate(listSchema, body)
