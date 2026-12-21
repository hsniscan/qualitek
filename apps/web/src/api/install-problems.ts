import { z } from 'zod/mini'
import type { InstallProblem } from './contract.ts'

// details of 422 install_rejected: { problems: [{ code, ...parameters }] } (decision 0012, §7).

const text = z.string()
const problemSchema = z.discriminatedUnion('code', [
  z.object({ code: z.literal('requirement_missing'), package: text, requires: text }),
  z.object({
    code: z.literal('major_mismatch'),
    package: text,
    requires: text,
    major: text,
    found: text,
  }),
  z.object({
    code: z.literal('id_collision'),
    section: text,
    id: text,
    package: text,
    installedBy: text,
  }),
  z.object({
    code: z.literal('field_collision'),
    package: text,
    recordType: text,
    fields: z.array(text),
  }),
  z.object({ code: z.enum(['no_admin_role', 'definition_too_large', 'invalid_definition']) }),
])
const detailsSchema = z.object({ problems: z.array(z.unknown()) })

/** The problems the page can put into words; anything else is dropped, never shown half-read. */
export function installProblems(details: unknown): readonly InstallProblem[] {
  const parsed = detailsSchema.safeParse(details)
  if (!parsed.success) return []
  return parsed.data.problems.flatMap((item) => {
    const problem = problemSchema.safeParse(item)
    return problem.success ? [problem.data] : []
  })
}
