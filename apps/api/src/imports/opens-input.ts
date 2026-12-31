// The body of the question what may be opened (decision 0034 §4). What a value may be is the engine's to say.
import type { JsonValue } from '@qualitek/definition'
import { IMPORT_LIMITS, LIMITS, type OpensRequest } from '@qualitek/engine'
import { z } from 'zod'
import type { Validated } from '../projects/route-spec.ts'

const name = z.string().min(1).max(LIMITS.path)
const id = z.uuid().transform((text) => text.toLowerCase())
const value: z.ZodType<JsonValue> = z.json()

const opensSchema: z.ZodType<OpensRequest> = z.strictObject({
  importId: name,
  opens: z
    .array(
      z.strictObject({
        ...{ type: name, id, key: z.record(name, value), values: z.record(name, value) },
      }),
    )
    .max(IMPORT_LIMITS.chunk.values),
})

export function validateOpens(body: Record<string, unknown>): Validated<OpensRequest> {
  const parsed = opensSchema.safeParse(body, { reportInput: false })
  if (parsed.success) return { ok: true, value: parsed.data }
  const parts = parsed.error.issues.map((issue) => String(issue.path[0] ?? 'body'))
  return {
    ok: false,
    fields: [...new Set(parts)].map((field) => ({ field, rule: 'invalid' })),
  }
}
