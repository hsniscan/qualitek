import { describe, expect, it } from 'vitest'
import { createApp } from './app.ts'
import type { DatabaseProbe } from './database.ts'
import { createLogger } from './logger.ts'
import {
  TEST_HOST,
  scriptedPeopleStore,
  testAuthDeps,
  testProjectsDeps,
} from './test-support/fakes.ts'
import { testPackagesDeps } from './test-support/packages.ts'

const silentLogger = createLogger({ level: 'error', write: () => undefined })

const fixedClock = (): Date => new Date('2026-01-02T03:04:05.000Z')

function appWith(probe: DatabaseProbe, probeTimeoutMs = 50): ReturnType<typeof createApp> {
  return createApp({
    probe,
    probeTimeoutMs,
    logger: silentLogger,
    now: fixedClock,
    auth: testAuthDeps(),
    projects: testProjectsDeps(),
    people: scriptedPeopleStore(),
    packages: testPackagesDeps(),
  })
}

async function getHealth(probe: DatabaseProbe, probeTimeoutMs?: number): Promise<Response> {
  return appWith(probe, probeTimeoutMs).request('/api/health', { headers: { host: TEST_HOST } })
}

describe('GET /api/health', () => {
  it('reports api and database up when the probe succeeds', async () => {
    const res = await getHealth(() => Promise.resolve(true))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      success: true,
      data: {
        status: 'ok',
        api: 'up',
        database: 'up',
        checked_at: '2026-01-02T03:04:05.000Z',
      },
      error: null,
    })
  })

  it('still answers with database unreachable when the probe reports failure', async () => {
    const res = await getHealth(() => Promise.resolve(false))

    expect(res.status).toBe(200)
    const body: unknown = await res.json()
    expect(body).toMatchObject({
      success: true,
      data: { status: 'degraded', api: 'up', database: 'unreachable' },
      error: null,
    })
  })

  it('treats a throwing probe as database unreachable instead of crashing', async () => {
    const res = await getHealth(() => Promise.reject(new Error('connect ECONNREFUSED')))

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ data: { database: 'unreachable' } })
  })

  it('treats a probe that never settles as unreachable after the timeout', async () => {
    const started = Date.now()
    const res = await getHealth(() => new Promise<boolean>(() => undefined), 30)

    expect(await res.json()).toMatchObject({ data: { database: 'unreachable' } })
    expect(Date.now() - started).toBeLessThan(1000)
  })
})

describe('unknown routes', () => {
  it('answer 404 in the standard envelope', async () => {
    const res = await appWith(() => Promise.resolve(true)).request('/api/nope', {
      headers: { host: TEST_HOST },
    })

    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ success: false, data: null, error: { code: 'not_found' } })
  })
})
