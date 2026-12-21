// Registration, login, logout and sessions through the HTTP API against a real, migrated scratch
// database, connected as the application role (decision 0010). Every value is made up (rule 9).
import { argon2Sync, randomBytes } from 'node:crypto'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import pg from 'pg'
import { withClient } from '@qualitek/db/testing'
import { displayNameAccepted } from '@qualitek/db/auth-rules'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TEST_SECRET, call, captureLogger, sessionPair } from '../test-support/fakes.ts'
import {
  createDbHarness,
  randomPeer,
  uniqueEmail,
  type DbHarness,
} from '../test-support/db-harness.ts'
import { createPgAuthStore } from './auth-store.ts'
import { addressKey } from './client-address.ts'
import { DUMMY_PREFIX, encodePhc, parsePhcPrefix } from './password.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}

beforeAll(async () => {
  h = await createDbHarness()
})

afterAll(async () => {
  await h?.close()
})

const PASSWORD = 'uzun-bir-parola-123'

interface Registered {
  readonly email: string
  readonly password: string
  readonly cookie: string
  readonly res: Response
}

async function register(
  app: Hono,
  over: Partial<{ email: string; password: string; displayName: string }> = {},
): Promise<Registered> {
  const email = over.email ?? uniqueEmail()
  const password = over.password ?? PASSWORD
  const res = await call(app, '/api/auth/register', {
    body: { email, displayName: over.displayName ?? 'Deneme Kişi', password, locale: 'tr' },
    peer: randomPeer(),
  })
  return { email, password, cookie: sessionPair(res), res }
}

const login = (
  app: Hono,
  email: string,
  password: string,
  extra: { cookie?: string; peer?: string } = {},
): Promise<Response> =>
  call(app, '/api/auth/login', {
    body: { email, password },
    peer: extra.peer ?? randomPeer(),
    ...(extra.cookie === undefined ? {} : { cookie: extra.cookie }),
  })

const me = (app: Hono, cookie: string): Promise<Response> => call(app, '/api/auth/me', { cookie })

const storedHash = async (email: string): Promise<string> =>
  withClient(harness().db.owner, async (owner) => {
    const r = await owner.query<{ password_hash: string }>(
      'select password_hash from app_user where lower(email) = lower($1)',
      [email],
    )
    return r.rows[0]?.password_hash ?? ''
  })

describe('register, me, logout', () => {
  it('registers, answers /me, logs out, and the old cookie no longer works', async () => {
    const { app } = harness().app()
    const user = await register(app, { displayName: '  Ayşe Yılmaz  ' })

    expect(user.res.status).toBe(201)
    const body = (await user.res.json()) as { data: { user: { id: string } } }
    const { id } = body.data.user
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect(body).toEqual({
      success: true,
      data: { user: { id, email: user.email, displayName: 'Ayşe Yılmaz', locale: 'tr' } },
      error: null,
    })

    const before = await me(app, user.cookie)
    expect(before.status).toBe(200)
    expect(await before.json()).toEqual(body)

    const out = await call(app, '/api/auth/logout', { body: {}, cookie: user.cookie })
    expect(out.status).toBe(200)
    expect(out.headers.get('set-cookie')).toBe(
      'qk_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax',
    )

    const after = await me(app, user.cookie)
    expect(after.status).toBe(401)
    expect(await after.json()).toEqual({
      success: false,
      data: null,
      error: { code: 'not_authenticated' },
    })

    // Logging out again (and without any session) still answers 200.
    expect((await call(app, '/api/auth/logout', { body: {}, cookie: user.cookie })).status).toBe(
      200,
    )
    expect((await call(app, '/api/auth/logout', { body: {} })).status).toBe(200)
  })
})

describe('login', () => {
  it('rotates the token: a new cookie each time; the presented one is revoked', async () => {
    const { app } = harness().app()
    const user = await register(app)

    const first = await login(app, user.email, user.password, { cookie: user.cookie })
    expect(first.status).toBe(200)
    const firstCookie = sessionPair(first)
    expect(firstCookie).not.toBe(user.cookie)
    expect((await me(app, user.cookie)).status).toBe(401)
    expect((await me(app, firstCookie)).status).toBe(200)

    const second = await login(app, user.email, user.password, { cookie: firstCookie })
    const secondCookie = sessionPair(second)
    expect(secondCookie).not.toBe(firstCookie)
    expect((await me(app, firstCookie)).status).toBe(401)
    expect((await me(app, secondCookie)).status).toBe(200)
  })

  it('leaves other sessions open when no session is presented', async () => {
    const { app } = harness().app()
    const user = await register(app)

    const other = await login(app, user.email, user.password)
    expect(other.status).toBe(200)
    expect((await me(app, user.cookie)).status).toBe(200)
    expect((await me(app, sessionPair(other))).status).toBe(200)
  })

  it('matches the address case-insensitively in the database only', async () => {
    const { app } = harness().app()
    const user = await register(app, { email: `Ahmet.${randomBytes(3).toString('hex')}@X.com` })

    const res = await login(app, user.email.toLowerCase().replace('x.com', 'x.COM'), user.password)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ data: { user: { email: user.email } } })
  })

  it('answers unknown address and wrong password identically, each with exactly one hash', async () => {
    const user = await register(harness().app().app)
    const unknown = harness().app()
    const wrong = harness().app()

    const a = await login(unknown.app, uniqueEmail('yok'), PASSWORD)
    const b = await login(wrong.app, user.email, 'yanlis-parola-123')

    expect(a.status).toBe(401)
    expect(b.status).toBe(401)
    expect(await a.text()).toBe(await b.text())
    expect([...a.headers.entries()].sort()).toEqual([...b.headers.entries()].sort())
    expect(unknown.hasher.calls).toHaveLength(1)
    expect(wrong.hasher.calls).toHaveLength(1)
    const dummySalt = parsePhcPrefix(DUMMY_PREFIX)?.salt
    expect(unknown.hasher.calls[0]?.salt.equals(dummySalt ?? Buffer.alloc(0))).toBe(true)
    expect(wrong.hasher.calls[0]?.salt.equals(dummySalt ?? Buffer.alloc(0))).toBe(false)
  })

  it('locks the sixth wrong attempt from one address with 429, Retry-After and no hash', async () => {
    const { app, hasher } = harness().app()
    const user = await register(app)
    const peer = randomPeer()
    const hashesBefore = hasher.calls.length

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      expect(
        (await login(app, user.email, 'yanlis-parola-123', { peer })).status,
        `attempt ${String(attempt)}`,
      ).toBe(401)
    }
    expect(hasher.calls.length - hashesBefore).toBe(5)

    const sixth = await login(app, user.email, 'yanlis-parola-123', { peer })
    expect(sixth.status).toBe(429)
    const retryAfter = Number(sixth.headers.get('retry-after'))
    expect(retryAfter).toBeGreaterThan(0)
    expect(retryAfter).toBeLessThanOrEqual(15 * 60)
    expect(await sixth.json()).toEqual({
      success: false,
      data: null,
      error: { code: 'too_many_attempts', details: { retryAfterSeconds: retryAfter } },
    })
    // The right password is locked too, and still costs no hash.
    expect((await login(app, user.email, user.password, { peer })).status).toBe(429)
    expect(hasher.calls.length - hashesBefore).toBe(5)
    // Another address is not locked.
    expect((await login(app, user.email, user.password)).status).toBe(200)
  })

  it('upgrades a hash with weaker parameters at the next successful login', async () => {
    const { app } = harness().app()
    const email = uniqueEmail('eski')
    const salt = randomBytes(16)
    const weak = { memory: 8192, passes: 1, parallelism: 1 }
    const tag = argon2Sync('argon2id', {
      message: PASSWORD,
      nonce: salt,
      parallelism: 1,
      tagLength: 32,
      memory: 8192,
      passes: 1,
    })
    await withClient(harness().db.owner, (owner) =>
      owner.query(
        `insert into app_user (email, display_name, locale, password_hash) values ($1, 'Eski Kişi', 'tr', $2)`,
        [email, encodePhc(weak, salt, tag)],
      ),
    )

    expect((await login(app, email, PASSWORD)).status).toBe(200)
    expect(await storedHash(email)).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/)
    expect((await login(app, email, PASSWORD)).status).toBe(200)
    expect((await login(app, email, 'yanlis-parola-123')).status).toBe(401)
  })
})

describe('passwords: Unicode and exactness', () => {
  it('registers with the NFC form and logs in with the NFD form', async () => {
    const { app } = harness().app()
    const nfc = 'Şifre-çğıöşü-İ'.normalize('NFC')
    const user = await register(app, { password: nfc })
    expect(user.res.status).toBe(201)

    expect((await login(app, user.email, nfc.normalize('NFD'))).status).toBe(200)
  })

  it('accepts 12 × "ş", rejects 11 code points and 257 bytes', async () => {
    const { app } = harness().app()
    expect((await register(app, { password: 'ş'.repeat(12) })).res.status).toBe(201)

    const short = await register(app, { password: 'ş'.repeat(11) })
    const long = await register(app, { password: 'a'.repeat(257) })
    expect(short.res.status).toBe(400)
    expect(await short.res.json()).toMatchObject({
      error: { details: { fields: [{ field: 'password', rule: 'too_short' }] } },
    })
    expect(long.res.status).toBe(400)
    expect(await long.res.json()).toMatchObject({
      error: { details: { fields: [{ field: 'password', rule: 'too_long' }] } },
    })
  })

  it('keeps leading and trailing spaces significant', async () => {
    const { app } = harness().app()
    const user = await register(app, { password: '  boşluklu-parola  ' })

    expect((await login(app, user.email, 'boşluklu-parola')).status).toBe(401)
    expect((await login(app, user.email, '  boşluklu-parola  ')).status).toBe(200)
  })
})

describe('validation through the API', () => {
  it.each([
    ['dotted capital İ', 'İpek@example.test', 'invalid_characters'],
    ['spaces inside', 'ad soyad@example.test', 'invalid_characters'],
    ['two @', 'a@b@example.test', 'invalid'],
    ['longer than 254', `a@${'b'.repeat(253)}`, 'too_long'],
  ])('rejects an email with %s', async (_label, email, rule) => {
    const { app } = harness().app()
    const res = await register(app, { email })
    expect(res.res.status).toBe(400)
    expect(await res.res.json()).toEqual({
      success: false,
      data: null,
      error: { code: 'validation_failed', details: { fields: [{ field: 'email', rule }] } },
    })
  })

  it('answers 409 email_taken for the same address in other letter cases', async () => {
    const { app } = harness().app()
    const tag = randomBytes(3).toString('hex')
    expect((await register(app, { email: `Ahmet.${tag}@X.com` })).res.status).toBe(201)

    const again = await register(app, { email: `ahmet.${tag}@x.COM` })
    expect(again.res.status).toBe(409)
    expect(await again.res.json()).toEqual({
      success: false,
      data: null,
      error: { code: 'email_taken' },
    })
    expect(again.res.headers.get('set-cookie')).toBeNull()
  })

  // Samples of db/tests/auth-flows.test.ts: the API gives the database's verdict.
  const NAMES: readonly (readonly [string, string, boolean])[] = [
    ['Turkish', 'Ahmet Yılmaz', true],
    ['dotted capital I', 'İbrahim Çağrı', true],
    ['ASCII spaces trimmed', '  İpek Şahin Ilgaz  ', true],
    ['Persian with ZWNJ', 'مهدی\u200Cزاده', true],
    ['CJK', '山田太郎', true],
    ['NBSP at the edges', '\u00A0Ad Soyad\u00A0', true],
    ['emoji ZWJ sequence', 'Ali 👨\u200D💻', true],
    ['digit only', '7', true],
    ['U+202F just outside a range', 'Ad\u202FSoyad', true],
    ['100 letters outside the BMP', '𝒜'.repeat(100), true],
    ['101 letters', 'ğ'.repeat(101), false],
    ['only spaces', '    ', false],
    ['soft hyphen', 'Ad\u00ADSoyad', false],
    ['direction override', 'Ad\u202ESoyad', false],
    ['zero width space', 'Ad\u200BSoyad', false],
    ['tag character', 'Ad\u{E0041}', false],
    ['C1 control', 'Ad\u0085Soyad', false],
    ['punctuation only', '-- !!', false],
    ['Hangul filler only', '\u3164', false],
    ['combining mark only', '\u0301', false],
  ]

  it.each(NAMES)('display name: %s', async (_label, name, accepted) => {
    expect(displayNameAccepted(name)).toBe(accepted)
    const { app } = harness().app()
    const res = await register(app, { displayName: name })
    expect(res.res.status).toBe(accepted ? 201 : 400)
  })
})

describe('registration pre-check against the database (H1)', () => {
  it('a client whose register counter is full gets 429 and costs no hash', async () => {
    const { app, hasher } = harness().app()
    const peer = randomPeer()
    await withClient(harness().db.owner, (owner) =>
      owner.query(
        `insert into auth_throttle (key_hash, window_started_at, attempts)
         values (sha256(convert_to('register:', 'UTF8') || $1::bytea), now(), 10)`,
        [addressKey(TEST_SECRET, peer)],
      ),
    )
    const res = await call(app, '/api/auth/register', {
      body: { email: uniqueEmail(), displayName: 'Deneme Kişi', password: PASSWORD, locale: 'tr' },
      peer,
    })
    expect(res.status).toBe(429)
    const retryAfter = Number(res.headers.get('retry-after'))
    expect(retryAfter).toBeGreaterThan(3500)
    expect(retryAfter).toBeLessThanOrEqual(3600)
    expect(hasher.calls).toHaveLength(0)
  })

  it('the 11th registration from one address is refused before hashing', async () => {
    const { app, hasher } = harness().app()
    const peer = randomPeer()
    const attempt = (): Promise<Response> =>
      call(app, '/api/auth/register', {
        body: {
          email: uniqueEmail(),
          displayName: 'Deneme Kişi',
          password: PASSWORD,
          locale: 'tr',
        },
        peer,
      })
    for (let i = 0; i < 10; i += 1) expect((await attempt()).status).toBe(201)
    expect(hasher.calls).toHaveLength(10)
    expect((await attempt()).status).toBe(429)
    expect(hasher.calls).toHaveLength(10)
  })

  it('an email_taken registration costs exactly one hash', async () => {
    const { app, hasher } = harness().app()
    const user = await register(app)
    const before = hasher.calls.length
    const again = await register(app, { email: user.email })
    expect(again.res.status).toBe(409)
    expect(hasher.calls.length - before).toBe(1)
  })

  it('displayNameOk asks the database as the application role, with auth_register trimming', async () => {
    const { store } = harness()
    const cases: readonly (readonly [string, boolean])[] = [
      ['Ahmet Yılmaz', true],
      ['  Ahmet Yılmaz  ', true],
      ['7', true],
      ['---', false],
      ['   ', false],
      ['Ad\u200BSoyad', false],
      ['Ad\u202ESoyad', false],
      ['ğ'.repeat(100), true],
      // Only passes if the query trims before it counts: 102 characters untrimmed.
      [` ${'ğ'.repeat(100)} `, true],
      ['ğ'.repeat(101), false],
    ]
    for (const [name, expected] of cases) {
      expect(await store.displayNameOk(name), JSON.stringify(name)).toBe(expected)
      // The same answer as the JavaScript rule on this setup (same Unicode version here).
      expect(displayNameAccepted(name), JSON.stringify(name)).toBe(expected)
    }
  })
})

describe('database unreachable (M3, live)', () => {
  it('a second app on a closed port answers 503 service_busy; logout still clears the cookie', async () => {
    // A port that was free a moment ago and has nothing listening now.
    const probe = createServer()
    await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
    const { port } = probe.address() as AddressInfo
    await new Promise<void>((resolve) =>
      probe.close(() => {
        resolve()
      }),
    )
    const pool = new pg.Pool({
      ...harness().db.appConfig,
      host: '127.0.0.1',
      port,
      max: 2,
      connectionTimeoutMillis: 2000,
    })
    try {
      const log = captureLogger()
      const { app, hasher } = harness().app({ store: createPgAuthStore(pool), logger: log.logger })
      const cookie = `qk_session=${'A'.repeat(43)}`
      const responses = [
        await login(app, uniqueEmail(), PASSWORD),
        await register(app).then((r) => r.res),
        await me(app, cookie),
      ]
      for (const res of responses) {
        expect(res.status).toBe(503)
        expect(res.headers.get('retry-after')).toBe('1')
        expect(await res.json()).toMatchObject({ error: { code: 'service_busy' } })
      }
      expect(hasher.calls).toHaveLength(0)
      const out = await call(app, '/api/auth/logout', { body: {}, cookie })
      expect(out.status).toBe(200)
      expect(out.headers.get('set-cookie')).toBe(
        'qk_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax',
      )
      const levels = log.lines.map((line) => (JSON.parse(line) as { level: string }).level)
      expect(levels).toEqual(['warn', 'warn', 'warn', 'warn'])
      expect(log.text()).toContain('"sqlstate":"ECONNREFUSED"')
    } finally {
      await pool.end()
    }
  })
})

describe('speed (decision 0009)', () => {
  it('answers a login in well under the limit; prints the median of five', async () => {
    const { app } = harness().app()
    const user = await register(app)
    const times: number[] = []
    for (let run = 0; run < 5; run += 1) {
      const started = performance.now()
      const res = await login(app, user.email, user.password)
      times.push(performance.now() - started)
      expect(res.status).toBe(200)
    }
    const median = [...times].sort((a, b) => a - b)[2] ?? Infinity
    process.stdout.write(
      `login median of 5: ${median.toFixed(0)} ms (${times.map((t) => t.toFixed(0)).join(', ')})\n`,
    )
    expect(median).toBeLessThan(1500)
  })
})
