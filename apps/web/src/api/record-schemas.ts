import { z } from 'zod/mini'

// A record as the server gives it to this person (decision 0019, section 1), in the answers that show
// one and in the refusal that says how it is now.

/** The values of a record by field. A group: item, then field. */
const valuesSchema = z.record(z.string(), z.unknown())

export const keyPartSchema = z.union([z.string(), z.object({ other: z.literal(true) })])

const doubtSchema = z.object({
  path: z.string(),
  rule: z.string(),
  /** This person may say that the value is right, and take that back. */
  mayApprove: z.optional(z.literal(true)),
})

const recordParts = {
  id: z.string(),
  version: z.number(),
  /** Null: records of the type have no key. */
  key: z.nullable(z.string()),
  values: valuesSchema,
  /** Texts of an import that do not fit their fields, by path: 'day', 'crew[1]'. Such a place is empty in `values`. */
  texts: z.optional(z.record(z.string(), z.string())),
  /** Values that are fine but doubtful (decision 0034 §4c): the id of a rule, or '$ahead' for a day still to come. */
  doubts: z.optional(z.array(doubtSchema)),
  /** Those somebody has looked at and said to be right: they are not marked any more. */
  approved: z.optional(z.array(doubtSchema)),
  /** Fields closed on this record only, because records of others are in them too. */
  closed: z.array(z.string()),
  /**
   * The keys it had before, the newest first, each in its parts. A part may be a company that is not
   * told: the page writes that in its own language.
   */
  previousKeys: z.optional(z.array(z.array(keyPartSchema))),
}
const rights = { delete: z.boolean(), assign: z.boolean() }

/** What this person may do with the record; not said of one in the bin. */
export interface RecordCan {
  readonly delete: boolean
  readonly assign: boolean
  /** Paths as in the list of fields of a role: 'weld_date', 'sides.heat_no', 'welders'. */
  readonly writable: readonly string[]
}

export const recordSchema = z.object({
  ...recordParts,
  can: z.optional(z.object({ ...rights, writable: z.array(z.string()) })),
})
export type ReadRecord = z.infer<typeof recordSchema>

/** In an answer with many records: `writable` is the place of its list among those of the answer. */
export const numberedParts = {
  ...recordParts,
  can: z.optional(z.object({ ...rights, writable: z.number() })),
}
export const writableSets = { writableSets: z.optional(z.array(z.array(z.string()))) }

interface Numbered {
  readonly can?:
    { readonly delete: boolean; readonly assign: boolean; readonly writable: number } | undefined
}
type WithCan<R> = Omit<R, 'can'> & { readonly can?: RecordCan }

/** Each row with its own list. A list that is not there opens nothing. */
export const withLists = <R extends Numbered>(
  rows: readonly R[],
  sets: readonly (readonly string[])[] = [],
): readonly WithCan<R>[] =>
  rows.map(({ can, ...row }) =>
    can === undefined ? row : { ...row, can: { ...can, writable: sets[can.writable] ?? [] } },
  )
