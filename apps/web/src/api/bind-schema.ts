import { z } from 'zod/mini'
import { recordFieldErrorSchema } from './record-refusals.ts'
import { described, fieldOption } from './option-schemas.ts'
import { opensSchema } from './views-client.ts'

// Linking a text that an upload left behind on all its records at once (decision 0034 §4a; its contract, section 6).

const seenRecord = z.object({ id: z.string(), version: z.number() })
export type SeenRecord = z.infer<typeof seenRecord>

export const bindCheckSchema = z.object({
  candidates: z.array(
    z.extend(z.pick(fieldOption, { id: true, label: true, values: true }), {
      version: z.number(),
      /** Null: it is nobody's, or this person is not told whose. */
      party: z.nullable(z.object({ id: z.string(), name: z.string() })),
      /** It belongs to another company than the records do. */
      otherParty: z.boolean(),
      /** What the text says besides it, and is gone once it is linked: the person is asked. */
      leaves: z.optional(z.array(z.string())),
    }),
  ),
  more: z.boolean(),
  describe: z.optional(described),
  /** So many records have the text, and into so many of them this person may write. */
  seen: z.number(),
  total: z.number(),
  /** Those, as many as one operation takes. */
  items: z.array(seenRecord),
  /** The record the text names can be opened by this person; `owner`: the field that says whose it is. */
  opens: z.optional(z.extend(opensSchema, { owner: z.optional(z.string()) })),
  stamp: z.string(),
})
export type BindCheck = z.infer<typeof bindCheckSchema>
export type BindOpens = NonNullable<BindCheck['opens']>
export type BindCandidate = BindCheck['candidates'][number]

export const boundSchema = z.object({
  /** Null: no part has written anything yet. */
  operationId: z.nullable(z.string()),
  /** Of this part, also when it was sent before. */
  written: z.number(),
  skipped: z.array(
    z.object({ id: z.string(), code: z.string(), fields: z.array(recordFieldErrorSchema) }),
  ),
  replayed: z.optional(z.literal(true)),
})
export type Bound = z.infer<typeof boundSchema>

/** A group of the list, as the list has it. */
export interface BindGroup {
  readonly path: string
  readonly text: string
  readonly party: string | null
}
export interface BindAsked extends BindGroup {
  /** A record they have looked for, in the place of those that are called so. */
  readonly target?: string
}
export interface BindSent extends BindGroup {
  /** The same in every part of one operation. */
  readonly requestId: string
  readonly person: string
  /** What a place of a link was called when they agreed to it; only of a place. */
  readonly name?: Readonly<Record<string, string>>
  readonly target: SeenRecord
  /** The text itself: they agreed that what it says besides the record goes. */
  readonly drops?: string
  /** At most 1,000. */
  readonly items: readonly SeenRecord[]
}
