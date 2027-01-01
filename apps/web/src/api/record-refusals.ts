import { z } from 'zod/mini'
import { labelSchema } from './install-client.ts'
import { recordSchema, type ReadRecord } from './record-schemas.ts'

// details of the refusals of a write (decision 0019, section 1). Each part is read on its own: one the
// page cannot read is left out, and the message of the code is shown without it.

/** What is wrong with one field; never the value. */
export const recordFieldErrorSchema = z.object({
  /** As in the list of fields of a role; empty: it is about the whole record. */
  path: z.string(),
  /** The item of a group, the row of a table, or a link that is there. */
  item: z.optional(z.string()),
  /** Of a link or a row that is written for the first time: which one in its list, from 0. */
  index: z.optional(z.number()),
  code: z.string(),
  /** text_left: what the text that stands there names besides, and would be gone. */
  left: z.optional(z.array(z.string())),
})
export type RecordFieldError = z.infer<typeof recordFieldErrorSchema>

const holderSchema = z.object({ id: z.string(), key: z.nullable(z.string()) })
const linkerSchema = z.object({
  type: z.string(),
  /** What such a record is called. */
  label: labelSchema,
  id: z.string(),
  key: z.nullable(z.string()),
})

export interface RecordRefusal {
  readonly fields?: readonly RecordFieldError[]
  /** key_taken: the record that has the number; not there when this person does not see it. */
  readonly holder?: z.infer<typeof holderSchema>
  /** version_conflict: the record as somebody else has left it. */
  readonly now?: ReadRecord
  /** record_linked: some of those that are linked to it. */
  readonly linkers?: readonly z.infer<typeof linkerSchema>[]
  /** record_linked: there are others, which this person does not see. */
  readonly hasHidden?: boolean
}

type Part = keyof RecordRefusal
const PARTS = {
  fields: ['fields', z.array(recordFieldErrorSchema)],
  holder: ['record', holderSchema],
  now: ['record', recordSchema],
  linkers: ['records', z.array(linkerSchema)],
  hasHidden: ['hasHidden', z.boolean()],
} as const satisfies Record<Part, readonly [string, z.ZodMiniType]>

const PARTS_OF: Readonly<Partial<Record<string, readonly Part[]>>> = {
  validation_failed: ['fields'],
  unknown_field: ['fields'],
  field_read_only: ['fields'],
  party_not_allowed: ['fields'],
  key_taken: ['fields', 'holder'],
  version_conflict: ['now'],
  record_linked: ['linkers', 'hasHidden'],
}

const objectSchema = z.record(z.string(), z.unknown())

/** Undefined: the answer says nothing more than its code. */
export function recordRefusal(code: string, details: unknown): RecordRefusal | undefined {
  const names = Object.hasOwn(PARTS_OF, code) ? (PARTS_OF[code] ?? []) : []
  const given = objectSchema.safeParse(details)
  if (!given.success) return undefined
  const read = names.flatMap((name) => {
    const [from, schema] = PARTS[name]
    const part = schema.safeParse(given.data[from])
    return part.success ? [[name, part.data] as const] : []
  })
  return read.length === 0 ? undefined : Object.fromEntries(read)
}
