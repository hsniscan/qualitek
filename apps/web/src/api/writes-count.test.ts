import { expect, it } from 'vitest'
import type { ApiClient } from './api-client.ts'
import { countingWrites } from './writes-count.ts'

it('counts what may have written, when it goes and when it has ended, and no question', async () => {
  const client = {
    request: () => Promise.resolve({ ok: true, data: null }),
  } as unknown as ApiClient
  const { api, writes } = countingWrites(client)
  const send = (method: 'GET' | 'POST', path: string): Promise<unknown> =>
    api.request(method, path, undefined as never)
  await send('GET', '/records/lift/texts')
  for (const asked of ['query', 'count', 'options', 'proposals/list'])
    await send('POST', `/records/lift/${asked}`)
  expect(writes()).toBe(0)
  const sent = send('POST', '/records/lift/batch')
  expect(writes()).toBe(1)
  await sent
  expect(writes()).toBe(2)
})
