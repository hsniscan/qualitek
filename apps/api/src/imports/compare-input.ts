// The body of a comparison (decision 0034 §3). What a cell may hold is the engine's to say; here only its form is.
import type { JsonValue } from '@qualitek/definition'
import { IMPORT_LIMITS, isStorable, LIMITS, type CompareRequest } from '@qualitek/engine'
import { z } from 'zod'
import type { Validated } from '../projects/route-spec.ts'

const name = z.string().min(1).max(LIMITS.path)
const id = z.uuid().transform((text) => text.toLowerCase())
const value: z.ZodType<JsonValue> = z.json()
const text = z.string().refine(isStorable)
const cell = z.union([
  z.strictObject({ value }),
  // of a cell that names several: what was chosen for each text several records are called by
  z.strictObject({ ref: text, chosen: z.record(text, id).optional() }),
  z.strictObject({ text }),
])

/** As `export/open` gives it: what the uploads of one file are known by. */
export const FILE_SOURCE = /^[\w-]{22}$/
const { records, values } = IMPORT_LIMITS.chunk
/** As much as a cell of Excel holds: a mark somebody wrote over is one that is not known, and refuses no other row. */
const MARK_MAX = 32_767
const own = z.strictObject({
  mark: z.string().max(MARK_MAX),
  touched: z.array(name).max(values),
  again: z.array(name).max(values).optional(),
  clears: z.array(name).max(values).optional(),
  empty: z.array(name).max(values).optional(),
  answer: z
    .discriminatedUnion('do', [
      z.strictObject({ do: z.literal('renumber') }),
      z.strictObject({ do: z.literal('new') }),
      z.strictObject({ do: z.literal('other'), id }),
    ])
    .optional(),
})
const sizeOf = (cells: CompareRequest['rows'][number]['cells']): number =>
  Object.values(cells).reduce(
    (n, one) => n + 1 + ('ref' in one ? Object.keys(one.chosen ?? {}).length : 0),
    0,
  )
const compareSchema: z.ZodType<CompareRequest> = z
  .strictObject({
    importId: name,
    runId: id.nullable(),
    fileSource: z.string().regex(FILE_SOURCE).optional(),
    opens: z.array(z.strictObject({ type: name, id, key: z.record(name, value) })).max(values),
    proposes: z.boolean().optional(),
    standIn: z.record(name, name),
    rows: z
      .array(
        z.strictObject({
          row: z.int().min(1),
          as: id.nullable(),
          cells: z.record(name, cell),
          own: own.optional(),
        }),
      )
      .min(1)
      .max(records),
  })
  .refine(({ rows }) => rows.reduce((n, { cells }) => n + sizeOf(cells), 0) <= values, {
    path: ['rows'],
  })
  // what was deleted was touched, and says nothing else
  .refine(
    ({ rows }) =>
      rows.every(({ cells, own: { clears = [], touched = [] } = {} }) =>
        clears.every((path) => touched.includes(path) && !Object.hasOwn(cells, path)),
      ),
    { path: ['rows'] },
  )

export function validateCompare(body: Record<string, unknown>): Validated<CompareRequest> {
  const parsed = compareSchema.safeParse(body, { reportInput: false })
  if (parsed.success) return { ok: true, value: parsed.data }
  const parts = parsed.error.issues.map((issue) => String(issue.path[0] ?? 'body'))
  return {
    ok: false,
    fields: [...new Set(parts)].map((field) => ({ field, rule: 'invalid' })),
  }
}
