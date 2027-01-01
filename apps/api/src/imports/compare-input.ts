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

const { records, values } = IMPORT_LIMITS.chunk
const sizeOf = (cells: CompareRequest['rows'][number]['cells']): number =>
  Object.values(cells).reduce(
    (n, one) => n + 1 + ('ref' in one ? Object.keys(one.chosen ?? {}).length : 0),
    0,
  )
const compareSchema: z.ZodType<CompareRequest> = z
  .strictObject({
    importId: name,
    runId: id.nullable(),
    opens: z.array(z.strictObject({ type: name, id, key: z.record(name, value) })).max(values),
    proposes: z.boolean().optional(),
    standIn: z.record(name, name),
    rows: z
      .array(
        z.strictObject({
          row: z.int().min(1),
          as: id.nullable(),
          cells: z.record(name, cell),
        }),
      )
      .min(1)
      .max(records),
  })
  .refine(({ rows }) => rows.reduce((n, { cells }) => n + sizeOf(cells), 0) <= values, {
    path: ['rows'],
  })

export function validateCompare(body: Record<string, unknown>): Validated<CompareRequest> {
  const parsed = compareSchema.safeParse(body, { reportInput: false })
  if (parsed.success) return { ok: true, value: parsed.data }
  const parts = parsed.error.issues.map((issue) => String(issue.path[0] ?? 'body'))
  return {
    ok: false,
    fields: [...new Set(parts)].map((field) => ({ field, rule: 'invalid' })),
  }
}
