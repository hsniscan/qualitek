// The body of a mapping that is kept (decision 0034 §6). Only its form is checked: what of it this person is told of, and
// so what is kept, the engine says.
import { IMPORT_LIMITS, isStorable, LIMITS, type MappingRequest } from '@qualitek/engine'
import { z } from 'zod'
import { parseId } from '../projects/ids.ts'
import type { Validated } from '../projects/route-spec.ts'
import type { RawParams } from '../projects/route-params.ts'
import { typeParams, type OneType } from '../records/record-params.ts'

const text = z.string().refine(isStorable)
const name = text.min(1).max(IMPORT_LIMITS.fileNameLength)
const path = text.min(1).max(LIMITS.path)
const origin = z.enum(['person', 'name', 'suggested'])
const one = z.union([text, z.number(), z.boolean(), z.null()])

const column = z
  .strictObject({
    ...{ group: text, name: text, nth: z.int().min(0) },
    ...{ left: text.nullable(), left_gap: z.int().min(0).nullable() },
    ...{ right: text.nullable(), right_gap: z.int().min(0).nullable() },
    ...{ path: path.nullable(), place: text.nullable(), origin },
  })
  .refine((c) => (c.left === null) === (c.left_gap === null))
  .refine((c) => (c.right === null) === (c.right_gap === null))

const mappingSchema: z.ZodType<MappingRequest> = z.strictObject({
  person: z.uuid().transform((id) => id.toLowerCase()),
  name,
  sheetName: name.nullable(),
  headerHash: z.string().regex(/^[\da-f]{64}$/),
  version: z.int32().min(1).nullable(),
  document: z.strictObject({
    form: z.literal(1),
    header_rows: z.union([z.literal(1), z.literal(2)]),
    // a column that is there twice would be told as one nobody has answered
    columns: z
      .array(column)
      .refine(
        (all) =>
          new Set(all.map((c) => JSON.stringify([c.group, c.name, c.nth]))).size === all.length,
      ),
    values: z.array(z.strictObject({ path, text, to: z.union([one, z.array(one)]), origin })),
    answers: z.array(z.strictObject({ path, question: text, seen: text, answer: text, origin })),
    fixes: z.array(
      z.strictObject({
        moves: z.array(z.strictObject({ from: path, to: path })),
        choices: z.array(path).nullable(),
        answer: path,
        origin,
      }),
    ),
  }),
})

export function validateMapping(body: Record<string, unknown>): Validated<MappingRequest> {
  const parsed = mappingSchema.safeParse(body, { reportInput: false })
  if (parsed.success) return { ok: true, value: parsed.data }
  const parts = parsed.error.issues.map((issue) => String(issue.path[0] ?? 'body'))
  return {
    ok: false,
    fields: [...new Set(parts)].map((field) => ({ field, rule: 'invalid' })),
  }
}

export interface OneMapping extends OneType {
  readonly mappingId: string
}
export function mappingParams(raw: RawParams): Validated<OneMapping> {
  const type = typeParams(raw)
  if (!type.ok) return type
  const mappingId = parseId(raw.path['mappingId'])
  return mappingId === null
    ? { ok: false, fields: [{ field: 'mappingId', rule: 'invalid' }] }
    : { ok: true, value: { ...type.value, mappingId } }
}
