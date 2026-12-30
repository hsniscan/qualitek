import { z } from 'zod/mini'
import type { OptionRefusal } from './contract.ts'
import { labelSchema } from './install-client.ts'
import { keptBySchema } from './kept-by.ts'

const takenSchema = z.object({ at: z.string(), isOpen: z.boolean(), like: labelSchema })
const keptSchema = z.object({
  options: z.array(z.object({ option: z.string(), keptBy: z.array(keptBySchema) })),
})
const fullSchema = z.object({ limit: z.number() })

/** What a refusal of other options says besides its code (decision 0031, 6b-4); undefined: nothing that can be read. */
export function optionRefusal(code: string, details: unknown): OptionRefusal | undefined {
  if (code === 'option_name_taken') {
    const { data } = takenSchema.safeParse(details)
    return data && { is: 'taken', ...data }
  }
  if (code === 'option_not_closable') {
    const { data } = keptSchema.safeParse(details)
    return data && { is: 'kept', ...data }
  }
  if (code !== 'options_full') return undefined
  const { data } = fullSchema.safeParse(details)
  return data && { is: 'full', ...data }
}
