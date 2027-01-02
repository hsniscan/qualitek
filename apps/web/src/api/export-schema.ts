import { z } from 'zod/mini'

// A table that is taken out to Excel (decision 0035 §8); the types of the server are in libs/engine,
// records/export/contract.ts.

/** Records of one `export/rows`. */
export const EXPORT_ROWS = 200

export const exportIdsSchema = z.union([
  z.object({
    ok: z.literal(true),
    /** In the order of the list. */
    ids: z.array(z.string()),
    /** The paths of the file, sealed: only the server reads it. */
    fileMark: z.string(),
    stamp: z.string(),
  }),
  z.object({
    ok: z.literal(false),
    code: z.literal('too_many'),
    count: z.number(),
    max: z.number(),
  }),
])
export type ExportIds = z.infer<typeof exportIdsSchema>

const exportRowSchema = z.object({
  id: z.string(),
  key: z.nullable(z.string()),
  values: z.record(z.string(), z.unknown()),
  /** As in `ReadRecord`. */
  texts: z.optional(z.record(z.string(), z.string())),
  closed: z.array(z.string()),
  /** The record as it was then, sealed. */
  mark: z.string(),
  /** Never written into the file. */
  cellKey: z.string(),
})
export type ExportRow = z.infer<typeof exportRowSchema>
export const exportRowsSchema = z.object({
  /** In the order of the ids; one that is gone or closed since is not there. */
  rows: z.array(exportRowSchema),
  stamp: z.string(),
})
export type ExportRows = z.infer<typeof exportRowsSchema>

export interface ExportRowsAsked {
  readonly ids: readonly string[]
  readonly columns: readonly string[]
}
