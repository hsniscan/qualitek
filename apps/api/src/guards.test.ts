// The request guards of decision 0010 §5 through the whole app: the Host check on every /api
// request (the DNS-rebinding defence), the Origin and Sec-Fetch-Site rule on state-changing
// requests, the security headers on every response, and log lines that never carry the raw path.
import { describe, expect, it } from 'vitest'
import { expectedHosts } from './guards.ts'
import {
  TEST_HOST,
  TEST_ORIGIN,
  call,
  captureLogger,
  scriptedStore,
  testApp,
} from './test-support/fakes.ts'

const LOGOUT = '/api/auth/logout'

/** An app whose logout always succeeds: a 200 there means the guards let the request through. */
const app = (appOrigin = TEST_ORIGIN): ReturnType<typeof testApp> =>
  testApp({ store: scriptedStore(), auth: { appOrigin } })

const post = (
  headers: Record<string, string>,
  options: { appOrigin?: string; noHost?: boolean } = {},
): Promise<Response> =>
  call(app(options.appOrigin), LOGOUT, {
    body: {},
    noOrigin: true,
    headers,
    ...(options.noHost === true ? { noHost: true } : {}),
  })

describe('expectedHosts', () => {
  it.each([
    ['http://127.0.0.1:4700', ['127.0.0.1:4700']],
    ['http://localhost:4700', ['localhost:4700']],
    ['http://kalite.example.test', ['kalite.example.test', 'kalite.example.test:80']],
    ['https://kalite.example.test', ['kalite.example.test', 'kalite.example.test:443']],
    ['https://kalite.example.test:8443', ['kalite.example.test:8443']],
    ['http://[::1]:4700', ['[::1]:4700']],
    ['https://Kalite.Example.Test', ['kalite.example.test', 'kalite.example.test:443']],
  ])('%s accepts exactly %j', (origin, hosts) => {
    expect([...expectedHosts(origin)].toSorted()).toEqual(hosts.toSorted())
  })
})

describe('Host must name APP_ORIGIN on every /api request (DNS rebinding)', () => {
  it('accepts the exact host, in any letter case, for GET and POST', async () => {
    for (const host of [TEST_HOST, TEST_HOST.toUpperCase()]) {
      const health = await call(app(), '/api/health', { headers: { host } })
      expect(health.status, host).toBe(200)
      const logout = await post({ host, origin: TEST_ORIGIN })
      expect(logout.status, host).toBe(200)
    }
  })

  it.each([
    ['another host', 'evil.example.test'],
    ['another port', '127.0.0.1:4701'],
    ['the API port', '127.0.0.1:4710'],
    ['localhost for a 127.0.0.1 origin', 'localhost:4700'],
    ['no port', '127.0.0.1'],
    ['a trailing dot', '127.0.0.1.:4700'],
    ['an empty value', ''],
  ])('rejects %s with 403 origin_rejected, GET included', async (_label, host) => {
    for (const res of [
      await call(app(), '/api/health', { headers: { host } }),
      await call(app(), '/api/auth/me', { headers: { host } }),
      await post({ host, origin: TEST_ORIGIN }),
      await post({ host, 'sec-fetch-site': 'same-origin' }),
    ]) {
      expect(res.status, host).toBe(403)
      expect(await res.json()).toEqual({
        success: false,
        data: null,
        error: { code: 'origin_rejected' },
      })
    }
  })

  it('rejects a request without a Host header', async () => {
    const res = await call(app(), '/api/health', { noHost: true })
    expect(res.status).toBe(403)
  })

  it('treats default ports as the same host', async () => {
    const origin = 'https://kalite.example.test'
    for (const host of ['kalite.example.test', 'kalite.example.test:443']) {
      const res = await post({ host, origin }, { appOrigin: origin })
      expect(res.status, host).toBe(200)
    }
    const wrongPort = await post({ host: 'kalite.example.test:80', origin }, { appOrigin: origin })
    expect(wrongPort.status).toBe(403)
  })

  it('does not apply to paths outside /api (they answer 404, not 403)', async () => {
    const res = await call(app(), '/elsewhere', { headers: { host: 'evil.example.test' } })
    expect(res.status).toBe(404)
  })
})

describe('Origin and Sec-Fetch-Site on state-changing requests', () => {
  const evil = 'http://evil.example.test'

  it.each([
    // [Origin, Sec-Fetch-Site, expected status]
    [TEST_ORIGIN, undefined, 200],
    [TEST_ORIGIN, 'same-origin', 200],
    [TEST_ORIGIN, 'cross-site', 200],
    [undefined, 'same-origin', 200],
    // An Origin that is present decides, whatever Sec-Fetch-Site says (DNS rebinding).
    [evil, 'same-origin', 403],
    ['null', 'same-origin', 403],
    ['', 'same-origin', 403],
    [`${TEST_ORIGIN}/`, 'same-origin', 403],
    [evil, undefined, 403],
    [evil, 'cross-site', 403],
    // Without Origin only same-origin passes.
    [undefined, 'same-site', 403],
    [undefined, 'cross-site', 403],
    [undefined, 'none', 403],
    [undefined, undefined, 403],
  ] as const)('Origin %j with Sec-Fetch-Site %j → %i', async (origin, site, status) => {
    const headers: Record<string, string> = {
      ...(origin === undefined ? {} : { origin }),
      ...(site === undefined ? {} : { 'sec-fetch-site': site }),
    }
    const res = await post(headers)
    expect(res.status).toBe(status)
    if (status === 403) {
      expect(await res.json()).toMatchObject({ error: { code: 'origin_rejected' } })
    }
  })

  it('leaves GET to the Host check only (no Origin rule)', async () => {
    const res = await call(app(), '/api/health', { headers: { origin: evil } })
    expect(res.status).toBe(200)
  })
})

describe('security headers on every response (L4)', () => {
  it.each([
    ['/', 'GET'],
    ['/unknown/path', 'GET'],
    ['/api/nope', 'GET'],
    ['/api/health', 'GET'],
    ['/api/auth/me', 'GET'],
  ])('%s carries nosniff and Referrer-Policy', async (path, method) => {
    const res = await call(app(), path, { method })
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('referrer-policy')).toBe('same-origin')
  })

  it('also on a 403 from the guards, and no-store on every /api response only', async () => {
    const rejected = await call(app(), '/api/health', { headers: { host: 'evil.example.test' } })
    expect(rejected.status).toBe(403)
    expect(rejected.headers.get('x-content-type-options')).toBe('nosniff')
    expect(rejected.headers.get('cache-control')).toBe('no-store')
    const root = await call(app(), '/')
    expect(root.headers.get('cache-control')).toBeNull()
    const apiLike = await call(app(), '/apix')
    expect(apiLike.headers.get('cache-control')).toBeNull()
    for (const path of ['/api/auth/me', '/api/health', '/api/projects', '/api/nope']) {
      const res = await call(app(), path)
      expect(res.headers.get('cache-control'), path).toBe('no-store')
    }
  })

  it('limits every /api body to 8 KiB, not only /api/auth', async () => {
    const res = await call(app(), '/api/accounts', {
      body: { id: 'x', name: 'a'.repeat(9000) },
      cookie: 'qk_session=x',
    })
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({
      success: false,
      data: null,
      error: { code: 'payload_too_large' },
    })
  })
})

describe('the limit of a role change (decision 0014 §15)', () => {
  const CHANGE = '/api/projects/0190a000-0000-7000-8000-0000000000b1/roles/change'
  const send = (path: string, bytes: number): Promise<Response> =>
    call(testApp(), path, { body: { pad: 'a'.repeat(bytes - 10) }, cookie: 'qk_session=x' })

  it('is 64 KiB, for that one route', async () => {
    // Past the limit of the body nobody is signed in: 401 says that the body was let through.
    expect((await send(CHANGE, 64 * 1024)).status).toBe(401)
    expect((await send(CHANGE, 64 * 1024 + 1)).status).toBe(413)
    for (const path of [
      CHANGE.replace('change', 'revert'),
      `${CHANGE}/`,
      `${CHANGE}/more`,
      '/api/projects/a/b/roles/change',
      `/x${CHANGE}`.replace('/x/api', '/api/x'),
    ]) {
      expect((await send(path, 8 * 1024 + 1)).status, path).toBe(413)
    }
  })
})

it('the limit of an arrangement of a table is 20 KiB, for that one route (decision 0021 §2)', async () => {
  const own = '/api/projects/0190a000-0000-7000-8000-0000000000b1/views/sample_table/arrangement'
  const send = async (path: string, bytes: number): Promise<number> =>
    (await call(testApp(), path, { body: { pad: 'a'.repeat(bytes - 10) }, cookie: 'qk_session=x' }))
      .status
  expect(await send(own, 20 * 1024)).toBe(401)
  expect(await send(own, 20 * 1024 + 1)).toBe(413)
  for (const path of [`${own}/more`, own.replace('/arrangement', ''), own.replace('views/', '')]) {
    expect(await send(path, 8 * 1024 + 1), path).toBe(413)
  }
})

it('the limit of the arrangement of a card is 64 KiB, for that one route (decision 0032, 7c)', async () => {
  const own = '/api/projects/0190a000-0000-7000-8000-0000000000b1/cards/sample_thing/layout'
  const send = async (path: string, bytes: number): Promise<number> =>
    (await call(testApp(), path, { body: { pad: 'a'.repeat(bytes - 10) }, cookie: 'qk_session=x' }))
      .status
  expect(await send(own, 64 * 1024)).toBe(401)
  expect(await send(own, 64 * 1024 + 1)).toBe(413)
  for (const path of [`${own}/revert`, own.replace('/layout', ''), own.replace('cards/', '')]) {
    expect(await send(path, 8 * 1024 + 1), path).toBe(413)
  }
})

it('the limit of a question about records is 64 KiB (decision 0019 §1)', async () => {
  const records = '/api/projects/0190a000-0000-7000-8000-0000000000b1/records/sample_thing'
  const send = async (path: string, bytes: number): Promise<number> =>
    (await call(testApp(), path, { body: { pad: 'a'.repeat(bytes - 10) }, cookie: 'qk_session=x' }))
      .status
  for (const name of ['query', 'count', 'create']) {
    expect(await send(`${records}/${name}`, 64 * 1024)).toBe(401)
    expect(await send(`${records}/${name}`, 64 * 1024 + 1)).toBe(413)
  }
  // a path that only begins like it is about something else
  for (const path of [
    records.replace('/records/', '/recordsx/'),
    records.replace('/records/', '/people/'),
  ])
    expect(await send(path, 8 * 1024 + 1), path).toBe(413)
})

describe('log lines name the route pattern, never the raw path or query (L5)', () => {
  it('an unmatched path is logged as "unmatched"', async () => {
    const log = captureLogger()
    const marker = 'PATHMARKER7f3a'
    await call(testApp({ logger: log.logger }), `/api/${marker}/x?q=${marker}`, {
      body: {},
      headers: { origin: 'http://evil.example.test' },
    })
    await call(testApp({ logger: log.logger }), `/api/${marker}`, {
      headers: { host: 'evil.example.test' },
    })
    expect(log.text()).toContain('"route":"unmatched"')
    expect(log.text()).not.toContain(marker)
    expect(log.text()).not.toContain('"path"')
  })

  it('a matched route is logged by its pattern, without the query', async () => {
    const log = captureLogger()
    const marker = 'QUERYMARKER9c1d'
    await call(testApp({ logger: log.logger }), `/api/auth/login?${marker}=1`, {
      body: { email: 'a@example.test', password: 'uzun-bir-parola' },
      headers: { origin: 'http://evil.example.test' },
    })
    const failing = testApp({
      logger: log.logger,
      store: scriptedStore({ loginStart: () => Promise.reject(new Error('boom')) }),
    })
    const res = await call(failing, `/api/auth/login?${marker}=1`, {
      body: { email: 'a@example.test', password: 'uzun-bir-parola' },
    })
    expect(res.status).toBe(500)
    const lines = log.lines.map((line) => JSON.parse(line) as Record<string, unknown>)
    expect(lines.map((line) => line['route'])).toEqual(['/api/auth/login', '/api/auth/login'])
    expect(log.text()).not.toContain(marker)
  })
})
