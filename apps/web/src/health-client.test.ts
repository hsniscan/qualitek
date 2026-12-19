import { describe, expect, it } from 'vitest'
import { fetchHealth } from './health-client.ts'

const healthBody = {
  success: true,
  data: {
    status: 'degraded',
    api: 'up',
    database: 'unreachable',
    checked_at: '2026-01-02T03:04:05.000Z',
  },
  error: null,
}

const respond =
  (body: unknown, status = 200): typeof fetch =>
  () =>
    Promise.resolve(new Response(JSON.stringify(body), { status }))

describe('fetchHealth', () => {
  it('returns the report from a valid envelope', async () => {
    await expect(fetchHealth(respond(healthBody))).resolves.toEqual({
      kind: 'ready',
      report: healthBody.data,
    })
  })

  it.each([
    ['network failure', (): Promise<Response> => Promise.reject(new Error('down'))],
    ['malformed body', respond({ success: true, data: { status: 'weird' }, error: null })],
    [
      'error envelope',
      respond({ success: false, data: null, error: { code: 'internal_error' } }, 500),
    ],
  ])('maps %s to api_unreachable', async (_name, fetchFn) => {
    await expect(fetchHealth(fetchFn)).resolves.toEqual({ kind: 'api_unreachable' })
  })
})
