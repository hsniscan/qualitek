import { z } from 'zod/mini'

/** The texts of a type that do not fit their fields, group by group (decision 0034, contract §6). */
export const textGroupsSchema = z.object({
  groups: z.array(
    z.object({
      /** As the columns of a table name it: `keepers[1]` is a place. */
      path: z.string(),
      /** `undefined`: a link, and nothing it could point to was found. */
      kind: z.enum(['undefined', 'unfit']),
      text: z.string(),
      party: z.nullable(z.object({ id: z.string(), name: z.string() })),
      count: z.number(),
    }),
  ),
  more: z.boolean(),
  stamp: z.string(),
})
export type TextGroups = z.infer<typeof textGroupsSchema>
export type TextGroup = TextGroups['groups'][number]
