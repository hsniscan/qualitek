import { z } from 'zod/mini'
import { KEPT_KINDS } from './contract.ts'
import { labelSchema } from './install-client.ts'

/** One thing that keeps a column in its table, or an option open (decision 0031): in a refusal, and on the page of the column. */
export const keptBySchema = z.object({
  kind: z.enum(KEPT_KINDS),
  labels: z.array(labelSchema),
  part: z.optional(z.enum(['new_row', 'section', 'archived'])),
  rows: z.optional(z.number()),
})
