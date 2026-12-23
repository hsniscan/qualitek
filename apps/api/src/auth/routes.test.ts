// The HTTP layer of registration and login with a scripted store and a fake hasher. The same
// flows against a real database are in auth.db.test.ts.
import { describe, expect, it, vi } from 'vitest'
import type { AuthStore, LoginFinishArgs, RegisterArgs } from './auth-store.ts'
import { addressKey } from './client-address.ts'
import { DUMMY_PREFIX, phcPrefix, CURRENT_PARAMS, type Argon2Hasher } from './password.ts'
import {
  TEST_HOST,
  TEST_ORIGIN,
  TEST_SECRET,
  call,
  captureLogger,
  scriptedStore,
  sessionPair,
  someUser,
  spyHasher,
  testApp,
} from '../test-support/fakes.ts'

const REGISTER = {
  email: 'kisi@example.test',
  displayName: 'Deneme Kişi',
  password: 'uzun-bir-parola',
  locale: 'tr',
}
const LOGIN = { email: 'kisi@example.test', password: 'uzun-bir-parola' }
const TOKEN = 'A'.repeat(43)

/** A store that lets every registration and login succeed and remembers the arguments. */
function happyStore(): AuthStore & {
  registers: RegisterArgs[]
  finishes: LoginFinishArgs[]
  starts: Buffer[]
} {
  const registers: RegisterArgs[] = []
  const finishes: LoginFinishArgs[] = []
  const starts: Buffer[] = []
  const user = someUser()
  const store = scriptedStore({
    registerStart: () => Promise.resolve({ retryAfterSeconds: 0 }),
    register: (args) => {
      registers.push(args)
      return Promise.resolve({ outcome: 'created', userId: user.userId })
    },
    loginStart: (_email, ipKey) => {
      starts.push(ipKey)
      return Promise.resolve({
        phcPrefix: phcPrefix(CURRENT_PARAMS, Buffer.alloc(16, 9)),
        retryAfterSeconds: 0,
      })
    },
    loginFinish: (args) => {
      finishes.push(args)
      return Promise.resolve({ outcome: 'ok', userId: user.userId })
    },
    sessionUser: () => Promise.resolve(user),
  })
  return Object.assign(store, { registers, finishes, starts })
}

describe('GET /api/auth/options', () => {
  it('reports whether registration is open', async () => {
    const open = await call(testApp(), '/api/auth/options')
    const closed = await call(
      testApp({ auth: { registrationEnabled: false } }),
      '/api/auth/options',
    )

    expect(await open.json()).toEqual({
      success: true,
      data: { registrationEnabled: true },
      error: null,
    })
    expect(await closed.json()).toMatchObject({ data: { registrationEnabled: false } })
  })
})

describe('registration switched off (REGISTRATION_ENABLED=false)', () => {
  it('answers 403 registration_disabled without hashing or calling the store', async () => {
    const hasher = spyHasher()
    const res = await call(
      testApp({ hasher, auth: { registrationEnabled: false } }),
      '/api/auth/register',
      {
        body: REGISTER,
      },
    )

    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({
      success: false,
      data: null,
      error: { code: 'registration_disabled' },
    })
    expect(hasher.calls).toHaveLength(0)
  })
})

describe('registration pre-check (auth_register_start)', () => {
  it('a throttled client gets 429 with Retry-After and no hash; register is never called', async () => {
    const hasher = spyHasher()
    const register = vi.fn<AuthStore['register']>()
    const store = scriptedStore({
      registerStart: () => Promise.resolve({ retryAfterSeconds: 1234 }),
      register,
    })

    const res = await call(testApp({ store, hasher }), '/api/auth/register', { body: REGISTER })

    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toBe('1234')
    expect(await res.json()).toEqual({
      success: false,
      data: null,
      error: { code: 'too_many_attempts', details: { retryAfterSeconds: 1234 } },
    })
    expect(hasher.calls).toHaveLength(0)
    expect(register).not.toHaveBeenCalled()
  })

  it('asks with the same address key that register then counts', async () => {
    const keys: Buffer[] = []
    const store = happyStore()
    const app = testApp({
      store: {
        ...store,
        registerStart: (ipKey) => {
          keys.push(ipKey)
          return Promise.resolve({ retryAfterSeconds: 0 })
        },
      },
    })
    await call(app, '/api/auth/register', { body: REGISTER, peer: '10.0.0.7' })
    expect(keys[0]?.equals(addressKey(TEST_SECRET, '10.0.0.7'))).toBe(true)
    expect(store.registers[0]?.ipKey.equals(keys[0] ?? Buffer.alloc(0))).toBe(true)
  })

  it('an email_taken registration still costs exactly one hash (it cannot be known earlier)', async () => {
    const hasher = spyHasher()
    const store = scriptedStore({
      registerStart: () => Promise.resolve({ retryAfterSeconds: 0 }),
      register: () => Promise.resolve({ outcome: 'email_taken' }),
    })
    const res = await call(testApp({ store, hasher }), '/api/auth/register', { body: REGISTER })
    expect(res.status).toBe(409)
    expect(hasher.calls).toHaveLength(1)
  })

  it('invalid input and a disabled registration reach neither the store nor the hasher', async () => {
    const hasher = spyHasher()
    const registerStart = vi.fn<AuthStore['registerStart']>()
    const store = scriptedStore({ registerStart })
    const invalid = await call(testApp({ store, hasher }), '/api/auth/register', {
      body: { ...REGISTER, password: 'kısa' },
    })
    const disabled = await call(
      testApp({ store, hasher, auth: { registrationEnabled: false } }),
      '/api/auth/register',
      { body: REGISTER },
    )
    expect([invalid.status, disabled.status]).toEqual([400, 403])
    expect(registerStart).not.toHaveBeenCalled()
    expect(hasher.calls).toHaveLength(0)
  })
})

describe('session cookie attributes', () => {
  it('http origin: qk_session, HttpOnly, SameSite=Lax, Path=/, 30 days, no Secure', async () => {
    const res = await call(testApp({ store: happyStore() }), '/api/auth/register', {
      body: REGISTER,
    })

    expect(res.status).toBe(201)
    expect(res.headers.get('set-cookie')).toMatch(
      /^qk_session=[A-Za-z0-9_-]{43}; Max-Age=2592000; Path=\/; HttpOnly; SameSite=Lax$/,
    )
  })

  it('https origin: __Host-qk_session with Secure, for register and login', async () => {
    const origin = 'https://kalite.example.test'
    const app = testApp({ store: happyStore(), auth: { appOrigin: origin } })
    const headers = { origin, host: 'kalite.example.test' }

    for (const [path, body] of [
      ['/api/auth/register', REGISTER],
      ['/api/auth/login', LOGIN],
    ] as const) {
      const res = await call(app, path, { body, headers })
      expect(res.headers.get('set-cookie'), path).toMatch(
        /^__Host-qk_session=[A-Za-z0-9_-]{43}; Max-Age=2592000; Path=\/; HttpOnly; SameSite=Lax; Secure$/,
      )
    }
  })

  it('logout clears the cookie with the same attributes, with or without a session', async () => {
    const http = await call(testApp(), '/api/auth/logout', { body: {} })
    const https = await call(
      testApp({ auth: { appOrigin: 'https://kalite.example.test' } }),
      '/api/auth/logout',
      {
        body: {},
        headers: { origin: 'https://kalite.example.test', host: 'kalite.example.test' },
      },
    )

    expect(http.status).toBe(200)
    expect(await http.json()).toEqual({ success: true, data: null, error: null })
    expect(http.headers.get('set-cookie')).toBe(
      'qk_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax',
    )
    expect(https.headers.get('set-cookie')).toBe(
      '__Host-qk_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax; Secure',
    )
  })

  it('logout revokes the presented session; a malformed cookie never reaches the store', async () => {
    const revokeSession = vi.fn<AuthStore['revokeSession']>().mockResolvedValue()
    const app = testApp({ store: scriptedStore({ revokeSession }) })

    await call(app, '/api/auth/logout', { body: {}, cookie: `qk_session=${TOKEN}` })
    await call(app, '/api/auth/logout', { body: {}, cookie: 'qk_session=not-a-token' })

    expect(revokeSession).toHaveBeenCalledTimes(1)
  })
})

describe('GET /api/auth/me', () => {
  it('answers 401 not_authenticated without a cookie, and with a malformed one without a lookup', async () => {
    const sessionUser = vi.fn<AuthStore['sessionUser']>().mockResolvedValue(null)
    const app = testApp({ store: scriptedStore({ sessionUser }) })

    const none = await call(app, '/api/auth/me')
    const bad = await call(app, '/api/auth/me', { cookie: 'qk_session=x'.padEnd(60, '=') })
    // The same 32 bytes as TOKEN in a non-canonical spelling (unused low bits set): no lookup.
    const variants = await Promise.all(
      ['B', 'C', 'D'].map((last) =>
        call(app, '/api/auth/me', { cookie: `qk_session=${'A'.repeat(42)}${last}` }),
      ),
    )
    expect(variants.map((res) => res.status)).toEqual([401, 401, 401])

    expect(none.status).toBe(401)
    expect(await none.json()).toEqual({
      success: false,
      data: null,
      error: { code: 'not_authenticated' },
    })
    expect(bad.status).toBe(401)
    expect(sessionUser).not.toHaveBeenCalled()
  })

  it('returns the user of a valid session', async () => {
    const user = someUser()
    const app = testApp({ store: scriptedStore({ sessionUser: () => Promise.resolve(user) }) })

    const res = await call(app, '/api/auth/me', { cookie: `qk_session=${TOKEN}` })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      success: true,
      data: {
        user: { id: user.userId, email: user.email, displayName: user.displayName, locale: 'tr' },
      },
      error: null,
    })
  })
})

describe('request guards', () => {
  const app = (): ReturnType<typeof testApp> => testApp({ store: happyStore() })

  it('rejects a foreign Origin with 403 origin_rejected and logs it', async () => {
    const log = captureLogger()
    const res = await call(
      testApp({ store: happyStore(), logger: log.logger }),
      '/api/auth/login',
      {
        body: LOGIN,
        headers: { origin: 'http://evil.example.test' },
      },
    )

    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({
      success: false,
      data: null,
      error: { code: 'origin_rejected' },
    })
    expect(log.text()).toContain('origin rejected')
  })

  it('rejects a state-changing request with neither Origin nor Sec-Fetch-Site', async () => {
    const res = await call(app(), '/api/auth/login', { body: LOGIN, noOrigin: true })
    expect(res.status).toBe(403)
  })

  it('rejects Sec-Fetch-Site: cross-site and same-site, accepts same-origin without Origin', async () => {
    for (const site of ['cross-site', 'same-site', 'none']) {
      const res = await call(app(), '/api/auth/login', {
        body: LOGIN,
        noOrigin: true,
        headers: { 'sec-fetch-site': site },
      })
      expect(res.status, site).toBe(403)
    }
    const ok = await call(app(), '/api/auth/login', {
      body: LOGIN,
      noOrigin: true,
      headers: { 'sec-fetch-site': 'same-origin' },
    })
    expect(ok.status).toBe(200)
  })

  it('compares the Origin exactly (no trailing slash, scheme or port variant)', async () => {
    for (const origin of [
      `${TEST_ORIGIN}/`,
      'https://127.0.0.1:4700',
      'http://127.0.0.1:4701',
      'null',
    ]) {
      const res = await call(app(), '/api/auth/login', { body: LOGIN, headers: { origin } })
      expect(res.status, origin).toBe(403)
    }
  })

  it('applies the Origin rule to every state-changing method on /api, not to GET', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const res = await call(app(), '/api/anything', {
        method,
        body: {},
        headers: { origin: 'http://evil.test' },
      })
      expect(res.status, method).toBe(403)
    }
    const me = await call(app(), '/api/auth/me', { headers: { origin: 'http://evil.test' } })
    expect(me.status).toBe(401)
  })

  it('answers 415 unsupported_media_type for anything but application/json', async () => {
    for (const type of [
      'text/plain',
      'application/x-www-form-urlencoded',
      'multipart/form-data; boundary=x',
    ]) {
      const res = await call(app(), '/api/auth/login', {
        body: JSON.stringify(LOGIN),
        headers: { 'content-type': type },
      })
      expect(res.status, type).toBe(415)
      expect(await res.json()).toMatchObject({ error: { code: 'unsupported_media_type' } })
    }
    const charset = await call(app(), '/api/auth/login', {
      body: LOGIN,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    })
    expect(charset.status).toBe(200)
  })

  it('answers 413 payload_too_large above 8 KiB, with or without Content-Length', async () => {
    const big = JSON.stringify({ ...LOGIN, pad: 'x'.repeat(8 * 1024) })
    const res = await call(app(), '/api/auth/login', { body: big })
    expect(res.status).toBe(413)
    expect(await res.json()).toMatchObject({ error: { code: 'payload_too_large' } })

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(big))
        controller.close()
      },
    })
    const chunked = await testApp().request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: TEST_ORIGIN, host: TEST_HOST },
      body: stream,
      duplex: 'half',
    })
    expect(chunked.status).toBe(413)
  })

  it('gives a foreign preflight no CORS headers', async () => {
    const res = await call(app(), '/api/auth/login', {
      method: 'OPTIONS',
      headers: { origin: 'http://evil.test', 'access-control-request-method': 'POST' },
    })

    const allow = [...res.headers.keys()].filter((name) => name.startsWith('access-control-'))
    expect(allow).toEqual([])
  })

  it('sets nosniff and Referrer-Policy on every API response and no-store on every /api one', async () => {
    const health = await call(app(), '/api/health')
    const missing = await call(app(), '/api/nope')
    const me = await call(app(), '/api/auth/me')

    for (const res of [health, missing, me]) {
      expect(res.headers.get('x-content-type-options')).toBe('nosniff')
      expect(res.headers.get('referrer-policy')).toBe('same-origin')
    }
    for (const res of [health, missing, me]) {
      expect(res.headers.get('cache-control')).toBe('no-store')
    }
  })
})

describe('client address for the throttle key', () => {
  async function ipKeyOf(
    peer: string,
    xff: string | undefined,
    trustProxy: boolean,
  ): Promise<Buffer | undefined> {
    const store = happyStore()
    await call(testApp({ store, auth: { trustProxy } }), '/api/auth/login', {
      body: LOGIN,
      peer,
      ...(xff === undefined ? {} : { headers: { 'x-forwarded-for': xff } }),
    })
    return store.starts[0]
  }

  it('ignores X-Forwarded-For when TRUST_PROXY is false', async () => {
    const key = await ipKeyOf('10.0.0.5', '198.51.100.1', false)
    expect(key?.equals(addressKey(TEST_SECRET, '10.0.0.5'))).toBe(true)
  })

  it('uses the rightmost X-Forwarded-For entry when TRUST_PROXY is true', async () => {
    const key = await ipKeyOf('10.0.0.5', '198.51.100.1, 198.51.100.2', true)
    expect(key?.equals(addressKey(TEST_SECRET, '198.51.100.2'))).toBe(true)
  })

  it('keys IPv6 peers by /64 and unwraps IPv4-mapped peers', async () => {
    const a = await ipKeyOf('2001:db8:5:6::1', undefined, false)
    const b = await ipKeyOf('2001:db8:5:6:aaaa::2', undefined, false)
    const mapped = await ipKeyOf('::ffff:192.0.2.4', undefined, false)
    expect(a?.equals(b ?? Buffer.alloc(0))).toBe(true)
    expect(mapped?.equals(addressKey(TEST_SECRET, '192.0.2.4'))).toBe(true)
  })

  it('passes the same key to both login steps', async () => {
    const store = happyStore()
    await call(testApp({ store }), '/api/auth/login', { body: LOGIN })
    expect(store.finishes[0]?.ipKey.equals(store.starts[0] ?? Buffer.alloc(0))).toBe(true)
  })
})

describe('login', () => {
  it('sends only the 43-character hash segment and the presented session to the database', async () => {
    const store = happyStore()
    await call(testApp({ store }), '/api/auth/login', {
      body: LOGIN,
      cookie: `qk_session=${TOKEN}`,
    })

    const args = store.finishes[0]
    expect(args?.hashSegment).toMatch(/^[A-Za-z0-9+/]{43}$/)
    expect(args?.presentedTokenHash).toHaveLength(32)
    expect(args?.rehashPhc).toBeNull()
  })

  it('answers 429 with Retry-After and no hash when the first step reports a lock', async () => {
    const hasher = spyHasher()
    const loginFinish = vi.fn<AuthStore['loginFinish']>()
    const store = scriptedStore({
      loginStart: () => Promise.resolve({ phcPrefix: DUMMY_PREFIX, retryAfterSeconds: 42 }),
      loginFinish,
    })

    const res = await call(testApp({ store, hasher }), '/api/auth/login', { body: LOGIN })

    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toBe('42')
    expect(await res.json()).toEqual({
      success: false,
      data: null,
      error: { code: 'too_many_attempts', details: { retryAfterSeconds: 42 } },
    })
    expect(hasher.calls).toHaveLength(0)
    expect(loginFinish).not.toHaveBeenCalled()
  })

  it('answers 429 when the second step throttles', async () => {
    const store = scriptedStore({
      loginStart: () => Promise.resolve({ phcPrefix: null, retryAfterSeconds: 0 }),
      loginFinish: () => Promise.resolve({ outcome: 'throttled', retryAfterSeconds: 7 }),
    })
    const res = await call(testApp({ store }), '/api/auth/login', { body: LOGIN })
    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toBe('7')
  })

  it.each([
    ['malformed JSON', '{"email": "a@b", "password": '],
    ['a JSON array', '[]'],
    ['a JSON string', '"text"'],
    ['JSON null', 'null'],
    ['an empty body', ''],
  ])(
    'answers 400 invalid_request (no details) for %s, on login and register',
    async (_label, body) => {
      for (const path of ['/api/auth/login', '/api/auth/register']) {
        const res = await call(testApp(), path, { body })
        expect(res.status, path).toBe(400)
        expect(await res.json(), path).toEqual({
          success: false,
          data: null,
          error: { code: 'invalid_request' },
        })
      }
    },
  )

  it('names every missing field as required for an empty JSON object', async () => {
    const res = await call(testApp(), '/api/auth/register', { body: {} })
    expect(await res.json()).toEqual({
      success: false,
      data: null,
      error: {
        code: 'validation_failed',
        details: {
          fields: ['email', 'displayName', 'password', 'locale'].map((field) => ({
            field,
            rule: 'required',
          })),
        },
      },
    })
  })

  it('returns the locale as tr or en and the display name as stored (trimmed)', async () => {
    const store = happyStore()
    const res = await call(testApp({ store }), '/api/auth/register', {
      body: { ...REGISTER, displayName: '  Deneme Kişi  ', locale: 'en' },
    })
    expect(store.registers[0]?.displayName).toBe('Deneme Kişi')
    expect(store.registers[0]?.locale).toBe('en')
    expect(await res.json()).toMatchObject({
      data: { user: { displayName: 'Deneme Kişi', locale: 'tr' } },
    })
  })
})

/** Exactly one info line naming the route and the field; never the name, e-mail or message. */
function expectNameRefusedLog(lines: readonly string[]): void {
  expect(lines).toHaveLength(1)
  const entry = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>
  expect(entry).toMatchObject({
    level: 'info',
    message: 'display name refused by the database',
    route: '/api/auth/register',
    field: 'displayName',
    status: 400,
  })
  expect(Object.keys(entry).sort()).toEqual([
    'field',
    'level',
    'message',
    'route',
    'status',
    'time',
  ])
  const text = lines.join('')
  expect(text).not.toContain(REGISTER.displayName)
  expect(text).not.toContain(REGISTER.email)
  expect(text).not.toContain('invalid argument')
}

describe('registration outcomes', () => {
  it('maps email_taken to 409 and throttled to 429', async () => {
    const open = (): Promise<{ retryAfterSeconds: number }> =>
      Promise.resolve({ retryAfterSeconds: 0 })
    const taken = scriptedStore({
      registerStart: open,
      register: () => Promise.resolve({ outcome: 'email_taken' }),
    })
    // The pre-check said open; the authoritative count in auth_register still throttles.
    const throttled = scriptedStore({
      registerStart: open,
      register: () => Promise.resolve({ outcome: 'throttled', retryAfterSeconds: 3600 }),
    })

    const a = await call(testApp({ store: taken }), '/api/auth/register', { body: REGISTER })
    const b = await call(testApp({ store: throttled }), '/api/auth/register', { body: REGISTER })

    expect(a.status).toBe(409)
    expect(await a.json()).toMatchObject({ error: { code: 'email_taken' } })
    expect(a.headers.get('set-cookie')).toBeNull()
    expect(b.status).toBe(429)
    expect(b.headers.get('retry-after')).toBe('3600')
  })

  // The database decides the letter-or-digit rule; on a newer Unicode version Node may accept a
  // name the database refuses (decision 0010, "Bilinen sınırlar").
  it('a display name the database refuses (QK010 p_display_name) is a field error, never echoed', async () => {
    const log = captureLogger()
    const refused = Object.assign(new Error('auth: invalid argument p_display_name'), {
      code: 'QK010',
      routine: 'exec_stmt_raise',
    })
    const store = scriptedStore({
      registerStart: () => Promise.resolve({ retryAfterSeconds: 0 }),
      register: () => Promise.reject(refused),
    })
    const res = await call(testApp({ store, logger: log.logger }), '/api/auth/register', {
      body: REGISTER,
    })
    expect(res.status).toBe(400)
    const text = await res.text()
    expect(JSON.parse(text)).toEqual({
      success: false,
      data: null,
      error: {
        code: 'validation_failed',
        details: { fields: [{ field: 'displayName', rule: 'invalid' }] },
      },
    })
    expect(text).not.toContain('auth:')
    expect(res.headers.get('set-cookie')).toBeNull()
    expectNameRefusedLog(log.lines)
  })

  it('a display name the database pre-check refuses costs no hash and never reaches register', async () => {
    const log = captureLogger()
    const hasher = spyHasher()
    const names: string[] = []
    const register = vi.fn<AuthStore['register']>()
    const store = scriptedStore({
      registerStart: () => Promise.resolve({ retryAfterSeconds: 0 }),
      displayNameOk: (name) => {
        names.push(name)
        return Promise.resolve(false)
      },
      register,
    })
    const res = await call(testApp({ store, hasher, logger: log.logger }), '/api/auth/register', {
      body: { ...REGISTER, displayName: `  ${REGISTER.displayName}  ` },
    })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      success: false,
      data: null,
      error: {
        code: 'validation_failed',
        details: { fields: [{ field: 'displayName', rule: 'invalid' }] },
      },
    })
    // The pre-check gets the name exactly as register would.
    expect(names).toEqual([REGISTER.displayName])
    expect(hasher.calls).toHaveLength(0)
    expect(register).not.toHaveBeenCalled()
    expect(res.headers.get('set-cookie')).toBeNull()
    expectNameRefusedLog(log.lines)
  })

  it('an accepted registration asks the pre-check once and costs exactly one hash', async () => {
    const hasher = spyHasher()
    const store = happyStore()
    const displayNameOk = vi.fn<AuthStore['displayNameOk']>(() => Promise.resolve(true))
    const res = await call(
      testApp({ store: { ...store, displayNameOk }, hasher }),
      '/api/auth/register',
      {
        body: REGISTER,
      },
    )
    expect(res.status).toBe(201)
    expect(displayNameOk).toHaveBeenCalledTimes(1)
    expect(hasher.calls).toHaveLength(1)
    expect(store.registers).toHaveLength(1)
  })

  it('a QK010 naming another argument still answers 400 invalid_request', async () => {
    for (const message of ['auth: invalid argument p_email', 'auth: something else']) {
      const error = Object.assign(new Error(message), { code: 'QK010' })
      const store = scriptedStore({
        registerStart: () => Promise.resolve({ retryAfterSeconds: 0 }),
        register: () => Promise.reject(error),
      })
      const res = await call(testApp({ store }), '/api/auth/register', { body: REGISTER })
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ error: { code: 'invalid_request' } })
    }
  })

  it('answers 400 validation_failed with field and rule only', async () => {
    const res = await call(testApp(), '/api/auth/register', {
      body: { ...REGISTER, password: 'kısa', locale: 'de' },
    })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      success: false,
      data: null,
      error: {
        code: 'validation_failed',
        details: {
          fields: [
            { field: 'password', rule: 'too_short' },
            { field: 'locale', rule: 'invalid' },
          ],
        },
      },
    })
  })

  it('passes the presented session hash so the database revokes it', async () => {
    const store = happyStore()
    const res = await call(testApp({ store }), '/api/auth/register', {
      body: REGISTER,
      cookie: `qk_session=${TOKEN}`,
    })
    expect(res.status).toBe(201)
    expect(store.registers[0]?.presentedTokenHash).toHaveLength(32)
    expect(sessionPair(res)).not.toBe(`qk_session=${TOKEN}`)
  })
})

describe('busy and failing dependencies', () => {
  it('answers 503 service_busy to the (1 + 32 + 1)th concurrent login with HASH_CONCURRENCY=1', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const slow: Argon2Hasher = async () => {
      await gate
      return Buffer.alloc(32)
    }
    const store = scriptedStore({
      loginStart: () => Promise.resolve({ phcPrefix: null, retryAfterSeconds: 0 }),
      loginFinish: () => Promise.resolve({ outcome: 'invalid' }),
    })
    const app = testApp({ store, hasher: slow, hashConcurrency: 1 })

    const first = Array.from({ length: 33 }, () => call(app, '/api/auth/login', { body: LOGIN }))
    // Let the 33 requests reach the hash queue before the 34th arrives.
    await new Promise((resolve) => setTimeout(resolve, 50))
    const last = await call(app, '/api/auth/login', { body: LOGIN })

    expect(last.status).toBe(503)
    expect(last.headers.get('retry-after')).toBe('1')
    expect(await last.json()).toEqual({
      success: false,
      data: null,
      error: { code: 'service_busy' },
    })
    release()
    const statuses = (await Promise.all(first)).map((res) => res.status)
    expect(new Set(statuses)).toEqual(new Set([401]))
  })

  it.each([
    ['QK010 → 400 invalid_request', { code: 'QK010' }, 400, 'invalid_request'],
    ['57014 → 503 service_busy', { code: '57014' }, 503, 'service_busy'],
    ['anything else → 500 internal_error', { code: '23505' }, 500, 'internal_error'],
    ['a plain error → 500 internal_error', {}, 500, 'internal_error'],
  ])('maps a database error: %s, logging only its class', async (_label, fields, status, code) => {
    const log = captureLogger()
    const error = Object.assign(new Error('secret-in-message'), fields, {
      detail: 'secret-in-detail',
      routine: 'exec_stmt',
    })
    const store = scriptedStore({ loginStart: () => Promise.reject(error) })

    const res = await call(testApp({ store, logger: log.logger }), '/api/auth/login', {
      body: LOGIN,
    })

    expect(res.status).toBe(status)
    expect(await res.json()).toMatchObject({ error: { code } })
    expect(log.text()).not.toContain('secret-in')
    if ('code' in fields) expect(log.text()).toContain(`"sqlstate":"${fields.code}"`)
  })
})

describe('database unreachable (M3)', () => {
  /** A made-up error of one connection-level kind; message and detail carry a marker. */
  const failure = (fields: Record<string, unknown>, message = 'secret-in-message'): Error =>
    Object.assign(new Error(message), { detail: 'secret-in-detail' }, fields)

  const connectionErrors: readonly (readonly [string, Error])[] = [
    ...['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'ECONNRESET', 'EHOSTUNREACH'].map(
      (code) => [code, failure({ code })] as const,
    ),
    ...[
      '08000',
      '08001',
      '08003',
      '08004',
      '08006',
      '08P01',
      '3D000',
      '57P01',
      '57P02',
      '57P03',
      '53300',
    ].map((code) => [`SQLSTATE ${code}`, failure({ code })] as const),
    // pg's own errors without a code: identified, never logged by their message.
    ['pool connect timeout', failure({}, 'timeout exceeded when trying to connect')],
    ['client connect timeout', failure({}, 'Connection terminated due to connection timeout')],
    ['connection lost', failure({}, 'Connection terminated unexpectedly')],
    ['a wrapped refusal', failure({ cause: failure({ code: 'ECONNREFUSED' }) }, 'wrapped')],
  ]

  it.each(connectionErrors)(
    '%s → 503 service_busy with Retry-After, logged at warn by class only',
    async (_label, error) => {
      const log = captureLogger()
      const store = scriptedStore({
        registerStart: () => Promise.reject(error),
        loginStart: () => Promise.reject(error),
        sessionUser: () => Promise.reject(error),
      })
      const app = testApp({ store, logger: log.logger })

      for (const res of [
        await call(app, '/api/auth/login', { body: LOGIN }),
        await call(app, '/api/auth/register', { body: REGISTER }),
        await call(app, '/api/auth/me', { cookie: `qk_session=${TOKEN}` }),
      ]) {
        expect(res.status).toBe(503)
        expect(res.headers.get('retry-after')).toBe('1')
        expect(await res.json()).toEqual({
          success: false,
          data: null,
          error: { code: 'service_busy' },
        })
      }
      const lines = log.lines.map((line) => JSON.parse(line) as Record<string, unknown>)
      expect(lines.map((line) => line['level'])).toEqual(['warn', 'warn', 'warn'])
      expect(lines.map((line) => line['route'])).toEqual([
        '/api/auth/login',
        '/api/auth/register',
        '/api/auth/me',
      ])
      expect(log.text()).not.toMatch(/secret-in|timeout exceeded|Connection terminated|wrapped/)
    },
  )

  // a full disk does not go away by trying again: somebody has to see it, and by its own name
  it.each(['53100', '53200'])(
    'SQLSTATE %s, no room → 503 too, logged as an error that does not speak of a connection',
    async (code) => {
      const log = captureLogger()
      const store = scriptedStore({ sessionUser: () => Promise.reject(failure({ code })) })
      const app = testApp({ store, logger: log.logger })
      const res = await call(app, '/api/auth/me', { cookie: `qk_session=${TOKEN}` })
      expect(res.status).toBe(503)
      expect(await res.json()).toMatchObject({ error: { code: 'service_busy' } })
      expect(log.lines.map((line) => JSON.parse(line) as unknown)).toMatchObject([
        ...[{ level: 'error', message: 'database out of disk or memory', sqlstate: code }],
      ])
      expect(log.text()).not.toMatch(/secret-in|unreachable/)
    },
  )

  it('logout clears the cookie and answers 200 even when the revoke call fails', async () => {
    for (const [, error] of [...connectionErrors, ['a bug', failure({ code: '23505' })] as const]) {
      const log = captureLogger()
      const store = scriptedStore({ revokeSession: () => Promise.reject(error) })
      const res = await call(testApp({ store, logger: log.logger }), '/api/auth/logout', {
        body: {},
        cookie: `qk_session=${TOKEN}`,
      })
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ success: true, data: null, error: null })
      expect(res.headers.get('set-cookie')).toBe(
        'qk_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax',
      )
      expect(log.text()).toContain('logout could not revoke the session')
      expect(log.text()).not.toMatch(/secret-in|timeout exceeded|Connection terminated|wrapped/)
    }
  })

  it('other database errors stay 500 internal_error at error level', async () => {
    const log = captureLogger()
    const store = scriptedStore({ loginStart: () => Promise.reject(failure({ code: '42P01' })) })
    const res = await call(testApp({ store, logger: log.logger }), '/api/auth/login', {
      body: LOGIN,
    })
    expect(res.status).toBe(500)
    expect(log.text()).toContain('"level":"error"')
  })
})
