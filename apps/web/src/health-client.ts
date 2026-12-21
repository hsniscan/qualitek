import { z } from 'zod/mini'

// The API answer is external data: validate it before use.
const healthReportSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  api: z.literal('up'),
  database: z.enum(['up', 'unreachable']),
  checked_at: z.string(),
})

// Same envelope as apps/api/src/envelope.ts.
const apiErrorSchema = z.object({ code: z.string(), details: z.optional(z.unknown()) })

const healthEnvelopeSchema = z.discriminatedUnion('success', [
  z.object({ success: z.literal(true), data: healthReportSchema, error: z.null() }),
  z.object({ success: z.literal(false), data: z.null(), error: apiErrorSchema }),
])

export type HealthReport = z.infer<typeof healthReportSchema>

export type HealthState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly report: HealthReport }
  | { readonly kind: 'api_unreachable' }

export const HEALTH_PATH = '/api/health'

export async function fetchHealth(fetchFn: typeof fetch = fetch): Promise<HealthState> {
  try {
    const response = await fetchFn(HEALTH_PATH, { headers: { accept: 'application/json' } })
    const parsed = healthEnvelopeSchema.safeParse(await response.json())
    if (!parsed.success || !parsed.data.success) return { kind: 'api_unreachable' }
    return { kind: 'ready', report: parsed.data.data }
  } catch {
    return { kind: 'api_unreachable' }
  }
}
