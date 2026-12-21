// Acceptance line of İş 3: "Parola düz metin olarak hiçbir yerde saklanmaz ve günlüklere
// yazılmaz". A unique marker is in every password, so it goes through every path, the failing ones
// included; it must appear in no log line, no response (body or header) and no column of any
// table. The stored PHC, its hash segment and the session token hashes must appear in no response
// and no log; the session tokens in no log; the e-mail address in no log and in no failure
// response (decision 0010 §9, "Bilinen sınırlar"). A marker in the request path or query must not
// reach the logs either (only the route pattern is logged).
import { createHash, randomBytes } from 'node:crypto'
import { withClient } from '@qualitek/db/testing'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TEST_ORIGIN, TEST_SECRET, call, captureLogger, type Call } from '../test-support/fakes.ts'
import {
  createDbHarness,
  randomPeer,
  uniqueEmail,
  type DbHarness,
} from '../test-support/db-harness.ts'
import { addressKey } from './client-address.ts'
import { parsePhc } from './password.ts'

let h: DbHarness | undefined
beforeAll(async () => {
  h = await createDbHarness()
})
afterAll(async () => {
  await h?.close()
})

/** Every form in which a value could leak: raw, base64 (standard and url), hex, URI-encoded. */
function forms(value: string): string[] {
  const bytes = Buffer.from(value, 'utf8')
  return [
    value,
    bytes.toString('base64').replace(/=+$/, ''),
    bytes.toString('base64url'),
    bytes.toString('hex'),
    encodeURIComponent(value),
  ]
}

const EVIL = 'http://evil.example.test'

describe('the password never leaves the request', () => {
  it('is in no log, response or table, whatever path it takes', async () => {
    if (h === undefined) throw new Error('harness not ready')
    const harness = h
    const marker = `MRK${randomBytes(8).toString('hex')}`
    const password = `${marker}-Parola`
    const wrong = `${marker}-Yanlis`
    const email = uniqueEmail('marker')
    const unknown = uniqueEmail('marker-yok')
    const log = captureLogger()
    const { app } = harness.app({ logger: log.logger })
    const failing = harness.app({
      logger: log.logger,
      store: {
        ...harness.store,
        loginStart: () =>
          Promise.reject(
            Object.assign(new Error(`boom ${password}`), {
              code: 'XX000',
              detail: `Key (password)=(${password})`,
              routine: 'exec_stmt',
              where: password,
            }),
          ),
      },
    }).app

    const seen: string[] = []
    const failures: string[] = []
    const send = async (
      target: typeof app,
      path: string,
      c: Call,
      failure = true,
    ): Promise<Response> => {
      const res = await call(target, path, { peer: randomPeer(), ...c })
      const text = [
        String(res.status),
        ...[...res.headers.entries()].flat(),
        await res.clone().text(),
      ]
      seen.push(...text)
      if (failure) failures.push(...text)
      return res
    }

    const registered = await send(
      app,
      '/api/auth/register',
      { body: { email, displayName: 'İşaret Kişi', password, locale: 'tr' } },
      false,
    )
    expect(registered.status).toBe(201)
    const cookie = (registered.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const loggedIn = await send(app, '/api/auth/login', { body: { email, password } }, false)
    expect(loggedIn.status).toBe(200)
    const meWith = await send(app, '/api/auth/me', { cookie }, false)
    expect(meWith.status).toBe(200)

    // A peer whose registration counter is full, and a peer that tries five wrong passwords.
    const lockedPeer = randomPeer()
    await withClient(harness.db.owner, (owner) =>
      owner.query(
        `insert into auth_throttle (key_hash, window_started_at, attempts)
         values (sha256(convert_to('register:', 'UTF8') || $1::bytea), now(), 10)`,
        [addressKey(TEST_SECRET, lockedPeer)],
      ),
    )
    const guesser = randomPeer()
    const guesses = []
    for (let i = 0; i < 6; i += 1) {
      guesses.push(
        await send(app, '/api/auth/login', { body: { email, password: wrong }, peer: guesser }),
      )
    }

    const statuses = [
      // Validation error with the marker in a field value.
      await send(app, '/api/auth/register', {
        body: { email: password, displayName: password, password: 'kısa', locale: password },
      }),
      await send(app, '/api/auth/login', { body: { email: `${password}@`, password } }),
      // Malformed JSON that contains it.
      await send(app, '/api/auth/login', { body: `{"email":"${email}","password":"${password}` }),
      // 413, 415, 403.
      await send(app, '/api/auth/login', { body: { email, password, pad: password.repeat(400) } }),
      await send(app, '/api/auth/login', {
        body: JSON.stringify({ email, password }),
        headers: { 'content-type': 'text/plain' },
      }),
      await send(app, '/api/auth/login', { body: { email, password }, headers: { origin: EVIL } }),
      // A database error whose message and detail quote it.
      await send(failing, '/api/auth/login', { body: { email, password } }),
      // Wrong password, unknown address.
      await send(app, '/api/auth/login', { body: { email, password: wrong } }),
      await send(app, '/api/auth/login', { body: { email: unknown, password } }),
      // Registration: address taken; throttled by the pre-check.
      await send(app, '/api/auth/register', {
        body: { email, displayName: 'İşaret Kişi', password: wrong, locale: 'tr' },
      }),
      await send(app, '/api/auth/register', {
        body: { email: unknown, displayName: 'İşaret Kişi', password, locale: 'tr' },
        peer: lockedPeer,
      }),
      // The marker in the path and the query of rejected and unmatched requests.
      await send(app, `/api/auth/login?${password}=1`, {
        body: { email, password },
        headers: { origin: EVIL },
      }),
      await send(app, `/api/${password}`, { body: { email, password }, headers: { origin: EVIL } }),
      await send(app, `/api/${password}`, { headers: { host: 'evil.example.test' } }),
      // /me without a session; logout (the session is closed); /me with the closed session.
      await send(app, '/api/auth/me', {}),
      await send(app, '/api/auth/logout', { body: {}, cookie }),
      await send(app, '/api/auth/me', { cookie }),
    ].map((res) => res.status)
    expect(guesses.map((res) => res.status)).toEqual([401, 401, 401, 401, 401, 429])
    expect(statuses).toEqual([
      400, 400, 400, 413, 415, 403, 500, 401, 401, 409, 429, 403, 403, 403, 401, 200, 401,
    ])

    // The stored hash is the current argon2id PHC.
    const tables = await withClient(harness.db.owner, async (owner) => {
      const stored = await owner.query<{ password_hash: string }>(
        'select password_hash from app_user where email = $1',
        [email],
      )
      const names = await owner.query<{ name: string }>(
        `select format('%I.%I', n.nspname, c.relname) as name
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where c.relkind in ('r', 'p')
            and n.nspname not in ('pg_catalog', 'information_schema')
            and n.nspname not like 'pg_toast%'`,
      )
      const rows: string[] = []
      for (const { name } of names.rows) {
        const r = await owner.query<{ row: string }>(
          `select row_to_json(t)::text as row from ${name} t`,
        )
        rows.push(...r.rows.map((row) => row.row))
      }
      return { phc: stored.rows[0]?.password_hash ?? '', rows, count: names.rows.length }
    })
    expect(tables.phc).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/)
    expect(tables.count).toBeGreaterThan(10)

    const logText = log.text()
    const responses = seen.join('\n')
    const database = tables.rows.join('\n')
    for (const form of [...forms(password), ...forms(wrong), ...forms(marker)]) {
      expect(logText, `log: ${form}`).not.toContain(form)
      expect(responses, `response: ${form}`).not.toContain(form)
      expect(database, `table: ${form}`).not.toContain(form)
    }

    // The session tokens never reach the logs; their stored hashes, the PHC and its hash part
    // reach neither the logs nor any response.
    const tokens = [registered, loggedIn].map(
      (res) => (res.headers.get('set-cookie') ?? '').split(';')[0]?.split('=')[1] ?? '',
    )
    expect(tokens.every((token) => /^[A-Za-z0-9_-]{43}$/.test(token))).toBe(true)
    const tokenHashes = tokens.flatMap((token) => {
      const hash = createHash('sha256').update(Buffer.from(token, 'base64url')).digest()
      return [
        hash.toString('hex'),
        hash.toString('base64').replace(/=+$/, ''),
        hash.toString('base64url'),
      ]
    })
    const segment = parsePhc(tables.phc)?.segment ?? 'missing'
    for (const secret of tokens) expect(logText, 'token in log').not.toContain(secret)
    for (const secret of [tables.phc, segment, ...tokenHashes, '$argon2id$']) {
      expect(logText, `log: ${secret}`).not.toContain(secret)
      expect(responses, `response: ${secret}`).not.toContain(secret)
    }
    // The address is never logged, and no failure answer repeats it.
    for (const address of [email, unknown]) {
      for (const form of forms(address)) {
        expect(logText, `log: ${form}`).not.toContain(form)
        expect(failures.join('\n'), `failure response: ${form}`).not.toContain(form)
      }
    }
    // The events themselves were logged, by class, route and user id only.
    expect(logText).toContain('registration succeeded')
    expect(logText).toContain('login succeeded')
    expect(logText).toContain('login failed')
    expect(logText).toContain('auth throttled')
    expect(logText).toContain('"route":"unmatched"')
    expect(logText).toContain('"sqlstate":"XX000"')
    expect(TEST_ORIGIN).toBeTruthy()
  })
})
