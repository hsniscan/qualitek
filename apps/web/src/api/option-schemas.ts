import { z } from 'zod/mini'
import { labelSchema } from './install-client.ts'
import { optionSchema } from './views-client.ts'

// A record somebody can choose, wherever it is offered: in the list of a cell, and for a text on many records.

export const fieldOption = z.object({
  id: z.string(),
  label: z.string(),
  /** By the paths in `describe`; one without a value is not there. */
  values: z.optional(z.record(z.string(), z.unknown())),
  /** What the record gives to a new row that links it (decision 0024, section 5.1), by its own fields. */
  gives: z.optional(z.record(z.string(), z.unknown())),
  /** A company: with it as the owner others see the record too. */
  shares: z.optional(z.literal(true)),
})
/** What stands beside the number, to tell two of them apart. */
export const described = z.object({
  columns: z.array(
    z.object({
      path: z.string(),
      label: labelSchema,
      type: z.string(),
      unit: z.optional(z.string()),
      list: z.optional(z.string()),
    }),
  ),
  lists: z.record(z.string(), z.array(optionSchema)),
})
