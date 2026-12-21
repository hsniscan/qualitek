// Registration, login and session flows of the six login functions (decision 0010), called as
// the application role. Counters and timestamps are read and moved by the owner. The attempt
// limits and concurrency are in auth-throttle.test.ts.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  DISPLAY_NAME_LETTER_OR_DIGIT,
  INVALID_ARGUMENT,
  codeOf,
  counter,
  displayNameAccepted,
  email,
  key32,
  loginFinish,
  loginStart,
  makePhc,
  register,
  registerStart,
  sessionUser,
  setCounter,
  trimDisplayName,
} from './helpers/auth.ts'
import type { Registration } from './helpers/auth.ts'
import { agreementWithDatabase } from './helpers/unicode-agreement.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})

afterAll(() => teardown([app, owner], db))

async function userRow(
  address: string,
): Promise<{ id: string; email: string; password_hash: string; last_login_at: Date | null }[]> {
  const r = await owner.query<{
    id: string
    email: string
    password_hash: string
    last_login_at: Date | null
  }>(
    'select id, email, password_hash, last_login_at from app_user where lower(email) = lower($1)',
    [address],
  )
  return r.rows
}

async function sessionCount(userId: string | null): Promise<number> {
  const r = await owner.query<{ n: number }>(
    'select count(*)::int as n from app_session where user_id = $1',
    [userId],
  )
  return r.rows[0]?.n ?? -1
}

const REGISTER = 'select * from auth_register($1, $2, $3, $4, $5, $6, $7)'

describe('registration (group 5)', () => {
  it('creates the user with the PHC as given, a valid session and last_login_at', async () => {
    const user = await register(app, { email: '  Mixed.Case@Example.test  ' })
    expect(user.result).toMatchObject({ outcome: 'created', retry_after_seconds: 0 })
    const rows = await userRow('mixed.case@example.test')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      id: user.result.user_id,
      email: 'Mixed.Case@Example.test',
      password_hash: user.password.phc,
    })
    expect(rows[0]?.last_login_at).toBeInstanceOf(Date)
    const session = await sessionUser(app, user.token)
    expect(session).toEqual([
      expect.objectContaining({
        user_id: user.result.user_id,
        email: 'Mixed.Case@Example.test',
        display_name: 'Test Kişi',
        locale: 'tr',
      }),
    ])
  })

  it('the same address in another case is email_taken and adds no user', async () => {
    const first = await register(app, { email: 'Same.Person@Example.test' })
    expect(first.result.outcome).toBe('created')
    const second = await register(app, { email: 'same.person@example.TEST' })
    expect(second.result).toEqual({ outcome: 'email_taken', user_id: null, retry_after_seconds: 0 })
    expect(await userRow('same.person@example.test')).toHaveLength(1)
    expect(await sessionUser(app, second.token)).toEqual([])
  })

  it('two parallel registrations of one address create exactly one user', async () => {
    const address = email('parallel')
    const clients = [await db.app(), await db.app()]
    try {
      const results = await Promise.all(clients.map((c) => register(c, { email: address })))
      expect(results.map((r) => r.result.outcome).toSorted()).toEqual(['created', 'email_taken'])
      expect(await userRow(address)).toHaveLength(1)
    } finally {
      await Promise.all(clients.map((c) => c.end()))
    }
  })

  it('accepts the edges of the address rule', async () => {
    for (const address of [
      `${'a'.repeat(64)}@example.test`,
      `${'b'.repeat(64)}@${'d'.repeat(189)}`,
      `user.${String(Date.now())}@localhost`,
      `o'brien+tag.${String(Date.now())}@example.test`,
    ]) {
      expect((await register(app, { email: address })).result.outcome, address).toBe('created')
    }
  })

  it('rejects invalid addresses with QK010 and inserts nothing', async () => {
    const bad = [
      'İsmail@example.test',
      'kişi@example.test',
      'a b@example.test',
      'a\tb@example.test',
      'a@b@example.test',
      'no-at-sign.example.test',
      `${'a'.repeat(65)}@example.test`,
      `${'b'.repeat(64)}@${'d'.repeat(190)}`,
      '@example.test',
      'user@',
      '',
      '   ',
      null,
    ]
    for (const address of bad) {
      const code = await codeOf(app, REGISTER, [
        address,
        'Ad',
        'tr',
        makePhc().phc,
        key32(),
        key32(),
        null,
      ])
      expect(code, String(address)).toBe(INVALID_ARGUMENT)
    }
    const n = await owner.query<{ n: number }>(
      `select count(*)::int as n from app_user
        where email like '%example.test' and (email ~ '[^!-~]' or email like '@%')`,
    )
    expect(n.rows[0]?.n).toBe(0)
  })

  it('rejects a bad display name, locale, PHC, token hash or address key with QK010', async () => {
    const ok = (): unknown[] => [email('bad'), 'Ad', 'tr', makePhc().phc, key32(), key32(), null]
    const salt = 'c2FsdHNhbHRzYWx0c2FsdA'
    const hash = 'A'.repeat(43)
    const cases: readonly [string, number, unknown][] = [
      ['empty name', 1, ''],
      ['blank name', 1, '   '],
      ['long name', 1, 'x'.repeat(101)],
      ['control character', 1, 'Ad\u0007Soyad'],
      ['tab in name', 1, 'Ad\tSoyad'],
      ['C1 control', 1, 'Ad\u0085Soyad'],
      ['null name', 1, null],
      ['locale de', 2, 'de'],
      ['locale upper case', 2, 'TR'],
      ['null locale', 2, null],
      ['padding', 3, `$argon2id$v=19$m=65536,t=3,p=4$${salt}$${hash}=`],
      ['argon2i', 3, `$argon2i$v=19$m=65536,t=3,p=4$${salt}$${hash}`],
      ['version 16', 3, `$argon2id$v=16$m=65536,t=3,p=4$${salt}$${hash}`],
      ['m too small', 3, `$argon2id$v=19$m=8191,t=3,p=4$${salt}$${hash}`],
      ['m too large', 3, `$argon2id$v=19$m=262145,t=3,p=4$${salt}$${hash}`],
      ['t zero', 3, `$argon2id$v=19$m=65536,t=0,p=4$${salt}$${hash}`],
      ['t eleven', 3, `$argon2id$v=19$m=65536,t=11,p=4$${salt}$${hash}`],
      ['p zero', 3, `$argon2id$v=19$m=65536,t=3,p=0$${salt}$${hash}`],
      ['p nine', 3, `$argon2id$v=19$m=65536,t=3,p=9$${salt}$${hash}`],
      ['short hash', 3, `$argon2id$v=19$m=65536,t=3,p=4$${salt}$${'A'.repeat(42)}`],
      ['short salt', 3, `$argon2id$v=19$m=65536,t=3,p=4$${salt.slice(1)}$${hash}`],
      ['url-safe base64', 3, `$argon2id$v=19$m=65536,t=3,p=4$${salt}$${'_'.repeat(43)}`],
      ['trailing newline', 3, `$argon2id$v=19$m=65536,t=3,p=4$${salt}$${hash}\n`],
      ['null phc', 3, null],
      ['token 31 bytes', 4, key32().subarray(0, 31)],
      ['token 33 bytes', 4, Buffer.concat([key32(), Buffer.from([0])])],
      ['null token', 4, null],
      ['ip key 31 bytes', 5, key32().subarray(0, 31)],
      ['null ip key', 5, null],
      ['presented token 31 bytes', 6, key32().subarray(0, 31)],
    ]
    for (const [label, index, value] of cases) {
      const args = ok()
      args[index] = value
      expect(await codeOf(app, REGISTER, args), label).toBe(INVALID_ARGUMENT)
    }
    // The edges of the PHC bounds are accepted.
    for (const params of ['m=8192,t=1,p=1', 'm=262144,t=10,p=8']) {
      const args = ok()
      args[3] = makePhc(params).phc
      expect(await codeOf(app, REGISTER, args), params).toBe('ok')
    }
  })

  describe('display names (rule in db/migrations/README.md)', () => {
    /** Asserts the database and the JS mirror (displayNameAccepted) agree on the name. */
    async function expectName(name: string, accepted: boolean, label: string): Promise<void> {
      expect(displayNameAccepted(name), `JS: ${label}`).toBe(accepted)
      const user = { email: email('name'), token: key32() }
      const args = [user.email, name, 'tr', makePhc().phc, user.token, key32(), null]
      expect(await codeOf(app, REGISTER, args), `DB: ${label}`).toBe(
        accepted ? 'ok' : INVALID_ARGUMENT,
      )
      if (accepted) {
        const [row] = await sessionUser(app, user.token)
        expect(row?.display_name, `stored: ${label}`).toBe(trimDisplayName(name))
      }
    }

    it('accepts names in any script, with joiners, NBSP, punctuation inside and emoji', async () => {
      const accepted: readonly [string, string][] = [
        ['Turkish', 'Ahmet Yılmaz'],
        ['Turkish capitals', 'Ayşe Gül ÖZTÜRK'],
        ['dotted capital I', 'İbrahim Çağrı'],
        ['ASCII spaces trimmed', '  İpek Şahin Ilgaz  '],
        ['Persian with ZWNJ', 'مهدی\u200Cزاده'],
        ['Arabic', 'محمد عبد الله'],
        ['Cyrillic', 'Иван Петров'],
        ['CJK', '山田太郎'],
        ['hyphen and apostrophe', "Jean-Luc O'Neil"],
        ['NBSP inside', 'Ad\u00A0Soyad'],
        ['NBSP at the edges is kept as typed', '\u00A0Ad Soyad\u00A0'],
        ['one emoji and letters', 'Deniz 🌊'],
        ['emoji ZWJ sequence', 'Ali 👨\u200D💻'],
        ['ZWJ inside', 'Ad\u200DSoyad'],
        ['digit only', '7'],
        // Just outside the rejected characters and ranges.
        ['U+00AC', 'Ad\u00ACSoyad'],
        ['U+200A', 'Ad\u200ASoyad'],
        ['U+2027', 'Ad\u2027Soyad'],
        ['U+202F', 'Ad\u202FSoyad'],
        ['U+205F', 'Ad\u205FSoyad'],
        ['U+2070', 'Ad\u2070Soyad'],
        ['U+FE0F variation selector', 'Ad\uFE0FSoyad'],
        ['U+FFFC', 'Ad\uFFFCSoyad'],
        ['100 non-ASCII letters', 'ğ'.repeat(100)],
        ['100 letters outside the BMP', '𝒜'.repeat(100)],
        ['100 letters and trimmed spaces', ` ${'Ş'.repeat(100)} `],
      ]
      for (const [label, name] of accepted) await expectName(name, true, label)
    })

    it('rejects every forbidden character at the start, middle and end', async () => {
      const forbidden: readonly [string, string][] = [
        ['U+0001 first C0 control', '\u0001'],
        ['U+001F last C0 control', '\u001F'],
        ['U+007F DEL', '\u007F'],
        ['U+009F last C1 control', '\u009F'],
        ['U+00AD soft hyphen', '\u00AD'],
        ['U+034F combining grapheme joiner', '\u034F'],
        ['U+061C Arabic letter mark', '\u061C'],
        ['U+180E Mongolian vowel separator', '\u180E'],
        ['U+200B zero width space', '\u200B'],
        ['U+200E left-to-right mark', '\u200E'],
        ['U+200F right-to-left mark', '\u200F'],
        ['U+2028 line separator', '\u2028'],
        ['U+202E right-to-left override', '\u202E'],
        ['U+2060 word joiner', '\u2060'],
        ['U+2066 left-to-right isolate', '\u2066'],
        ['U+2069 pop directional isolate', '\u2069'],
        ['U+206F nominal digit shapes', '\u206F'],
        ['U+FEFF byte order mark', '\uFEFF'],
        ['U+FFF9 interlinear annotation anchor', '\uFFF9'],
        ['U+FFFB interlinear annotation terminator', '\uFFFB'],
        ['U+E0000 first tag block code point', '\u{E0000}'],
        ['U+E0001 language tag', '\u{E0001}'],
        ['U+E007F cancel tag', '\u{E007F}'],
      ]
      for (const [label, ch] of forbidden) {
        for (const [where, name] of [
          ['start', `${ch}Ad`],
          ['middle', `Ad${ch}Soyad`],
          ['end', `Ad${ch}`],
        ] as const) {
          await expectName(name, false, `${label} at the ${where}`)
        }
      }
    })

    it('rejects names without a letter or digit, and the length limits hold', async () => {
      const fillers: readonly [string, string][] = [
        ['ASCII space', ' '],
        ['NBSP', '\u00A0'],
        ['U+2003 em space', '\u2003'],
        ['U+3000 ideographic space', '\u3000'],
        ['U+3164 Hangul filler', '\u3164'],
        ['U+115F Hangul choseong filler', '\u115F'],
        ['U+1160 Hangul jungseong filler', '\u1160'],
        ['U+FFA0 halfwidth Hangul filler', '\uFFA0'],
        ['U+2800 Braille blank', '\u2800'],
        ['ZWNJ', '\u200C'],
        ['ZWJ', '\u200D'],
        ['hyphen', '-'],
      ]
      for (const [label, ch] of fillers) {
        await expectName(ch.repeat(3), false, `only ${label}`)
        await expectName(`  ${ch}  `, false, `only ${label} between spaces`)
      }
      await expectName("-'. ,!?", false, 'only punctuation')
      await expectName('\u00A0\u3164\u200C\u2800 \u2003', false, 'mixed fillers')
      await expectName('', false, 'empty')
      await expectName('ğ'.repeat(101), false, '101 non-ASCII letters')
      await expectName('𝒜'.repeat(101), false, '101 letters outside the BMP')
    })

    // Exactly on the same Unicode version; otherwise only on code points both versions assign
    // (helpers/unicode-agreement.ts).
    // The exported rule the API's Zod schema uses (DISPLAY_NAME_LETTER_OR_DIGIT) against the
    // letter-or-digit pattern of auth_register (0007), Hangul fillers excluded on both sides.
    it("the JS letter test matches pg_unicode_fast's [[:alnum:]] on every code point", async () => {
      const r = await owner.query<{ cps: number[] }>(
        `select array_agg(i order by i) as cps from generate_series(1, 1114111) as i
          where (i < 55296 or i > 57343)
            and chr(i) collate pg_catalog.pg_unicode_fast ~ $1`,
        [String.raw`(?![\u115F\u1160\u3164\uFFA0])[[:alnum:]]`],
      )
      const database = r.rows[0]?.cps ?? []
      const js: number[] = []
      for (let cp = 1; cp <= 0x10ffff; cp += 1) {
        if (cp >= 0xd800 && cp <= 0xdfff) continue
        if (DISPLAY_NAME_LETTER_OR_DIGIT.test(String.fromCodePoint(cp))) js.push(cp)
      }
      expect(database.length).toBeGreaterThan(100_000)
      const agreement = await agreementWithDatabase(owner, database, js)
      expect(agreement.unexplained, agreement.problem ?? '').toEqual([])
    })
  })

  it('a created user closes the presented session; email_taken and throttled do not', async () => {
    const first = await register(app)
    const second = await register(app, { presented: first.token })
    expect(second.result.outcome).toBe('created')
    expect(await sessionUser(app, first.token)).toEqual([])
    expect(await sessionUser(app, second.token)).toHaveLength(1)

    const taken = await register(app, { email: first.email, presented: second.token })
    expect(taken.result.outcome).toBe('email_taken')
    expect(await sessionUser(app, second.token)).toHaveLength(1)

    const ip = key32()
    await setCounter(owner, { purpose: 'register', key: ip }, 10)
    const throttled = await register(app, { ip, presented: second.token })
    expect(throttled.result.outcome).toBe('throttled')
    expect(await sessionUser(app, second.token)).toHaveLength(1)

    // An unknown or already closed presented session changes nothing and is no error.
    expect((await register(app, { presented: key32() })).result.outcome).toBe('created')
    expect((await register(app, { presented: first.token })).result.outcome).toBe('created')
  })

  it('the 11th registration from one address key within the hour is throttled', async () => {
    const ip = key32()
    const reg = { purpose: 'register', key: ip } as const
    for (let i = 0; i < 10; i += 1) {
      expect((await register(app, { ip })).result.outcome).toBe('created')
    }
    const eleventh = await register(app, { ip })
    expect(eleventh.result.outcome).toBe('throttled')
    expect(eleventh.result.user_id).toBeNull()
    expect(eleventh.result.retry_after_seconds).toBeGreaterThan(0)
    expect(eleventh.result.retry_after_seconds).toBeLessThanOrEqual(3600)
    expect(await userRow(eleventh.email)).toEqual([])
    expect(await counter(owner, reg)).toMatchObject({ attempts: 11 })
    // Another key is not affected; invalid calls are not counted.
    expect((await register(app, { ip: key32() })).result.outcome).toBe('created')
    const fresh = key32()
    await codeOf(app, REGISTER, ['bad', 'Ad', 'tr', makePhc().phc, key32(), fresh, null])
    expect(await counter(owner, { purpose: 'register', key: fresh })).toBeUndefined()
    // After the hour the window starts over.
    await setCounter(owner, reg, 11, '61 minutes')
    expect((await register(app, { ip })).result.outcome).toBe('created')
    expect(await counter(owner, reg)).toMatchObject({ attempts: 1 })
  })
})

describe('registration pre-check: auth_register_start (group 5b)', () => {
  // Each case sets the address key's register counter, asks auth_register_start, then calls
  // auth_register on the same counter: the pre-check reports a lock exactly when the
  // registration itself is throttled, with the same wait.
  it.each([
    [0, '0 seconds', false],
    [9, '0 seconds', false],
    [10, '0 seconds', true],
    [11, '0 seconds', true],
    [40, '59 minutes', true],
    [10, '61 minutes', false],
    [10, '60 minutes', false],
  ])(
    'with %i attempts started %s ago: locked=%s, as auth_register decides',
    async (attempts, ago, locked) => {
      const ip = key32()
      const reg = { purpose: 'register', key: ip } as const
      if (attempts > 0) await setCounter(owner, reg, attempts, ago)
      const retry = await registerStart(app, ip)
      const result = (await register(app, { ip })).result
      expect(retry > 0).toBe(locked)
      expect(result.outcome).toBe(locked ? 'throttled' : 'created')
      if (locked) {
        expect(Math.abs(retry - result.retry_after_seconds)).toBeLessThanOrEqual(1)
        expect(retry).toBeLessThanOrEqual(3600)
      } else {
        expect(retry).toBe(0)
      }
    },
  )

  it('uses the register counter only: login counters of the same key do not lock it', async () => {
    const ip = key32()
    await setCounter(owner, { purpose: 'login_ip', key: ip }, 1000)
    expect(await registerStart(app, ip)).toBe(0)
    await setCounter(owner, { purpose: 'register', key: ip }, 10)
    expect(await registerStart(app, ip)).toBeGreaterThan(0)
    expect(await registerStart(app, key32())).toBe(0)
  })

  it('rejects a missing or wrong-length address key with QK010', async () => {
    const sql = 'select * from auth_register_start($1)'
    for (const value of [null, key32().subarray(1), Buffer.concat([key32(), Buffer.from([0])])]) {
      expect(await codeOf(app, sql, [value])).toBe(INVALID_ARGUMENT)
    }
  })

  it('never writes: row counts and values unchanged, no transaction id assigned', async () => {
    const locked = key32()
    await setCounter(owner, { purpose: 'register', key: locked }, 10)
    const snapshot = async (): Promise<unknown> =>
      (
        await owner.query(
          `select (select count(*)::int from auth_throttle) as throttle,
                  (select sum(attempts)::int from auth_throttle) as attempts,
                  (select max(window_started_at) from auth_throttle) as windows,
                  (select count(*)::int from app_session) as sessions,
                  (select count(*)::int from app_user) as users`,
        )
      ).rows
    const before = await snapshot()
    await app.query('begin')
    try {
      for (const ip of [locked, key32(), key32()]) await registerStart(app, ip)
      const xid = await app.query<{ xid: string | null }>(
        'select pg_current_xact_id_if_assigned()::text as xid',
      )
      expect(xid.rows).toEqual([{ xid: null }])
    } finally {
      await app.query('rollback')
    }
    expect(await snapshot()).toEqual(before)
  })
})

describe('login (group 6)', () => {
  let user: Registration

  beforeAll(async () => {
    user = await register(app)
  })

  it('a correct segment: ok, a new session, last_login_at, pair and email counters reset', async () => {
    const ip = key32()
    const pair = { purpose: 'login_pair', email: user.email, ip } as const
    await loginFinish(app, { email: user.email, segment: makePhc().segment, ip })
    expect(await counter(owner, pair)).toMatchObject({ attempts: 1 })
    const before = (await userRow(user.email))[0]?.last_login_at
    const token = key32()
    const result = await loginFinish(app, {
      email: user.email.toUpperCase(),
      segment: user.password.segment,
      ip,
      token,
    })
    expect(result).toEqual({ outcome: 'ok', user_id: user.result.user_id, retry_after_seconds: 0 })
    expect(await sessionUser(app, token)).toEqual([
      expect.objectContaining({ user_id: user.result.user_id }),
    ])
    expect(await counter(owner, pair)).toMatchObject({ attempts: 0 })
    expect(await counter(owner, { purpose: 'login_email', email: user.email })).toMatchObject({
      attempts: 0,
    })
    const after = (await userRow(user.email))[0]?.last_login_at
    expect(after?.getTime()).toBeGreaterThan(before?.getTime() ?? 0)
  })

  it('a wrong segment: invalid, no session, rehash ignored, all three counters move', async () => {
    const own = await register(app)
    const ip = key32()
    const sessions = await sessionCount(own.result.user_id)
    const hash = (await userRow(own.email))[0]?.password_hash
    const token = key32()
    const result = await loginFinish(app, {
      email: own.email,
      segment: makePhc().segment,
      ip,
      token,
      rehash: makePhc().phc,
    })
    expect(result).toEqual({ outcome: 'invalid', user_id: null, retry_after_seconds: 0 })
    expect(await sessionCount(own.result.user_id)).toBe(sessions)
    expect(await sessionUser(app, token)).toEqual([])
    expect((await userRow(own.email))[0]?.password_hash).toBe(hash)
    expect(await counter(owner, { purpose: 'login_pair', email: own.email, ip })).toMatchObject({
      attempts: 1,
    })
    expect(await counter(owner, { purpose: 'login_email', email: own.email })).toMatchObject({
      attempts: 1,
    })
    expect(await counter(owner, { purpose: 'login_ip', key: ip })).toMatchObject({ attempts: 1 })
  })

  it('an unknown, an invalid or a password-less address looks exactly like a wrong password', async () => {
    const passwordless = email('nopass')
    await owner.query(`insert into app_user (email, display_name) values ($1, 'No Pass')`, [
      passwordless,
    ])
    const observe = async (
      address: string | null,
    ): Promise<readonly [unknown, unknown, unknown, unknown, unknown]> => {
      const ip = key32()
      const start = await loginStart(app, address, ip)
      const result = await loginFinish(app, { email: address, segment: makePhc().segment, ip })
      const p = await counter(owner, { purpose: 'login_pair', email: address, ip })
      const e = await counter(owner, { purpose: 'login_email', email: address })
      const i = await counter(owner, { purpose: 'login_ip', key: ip })
      return [result, p?.attempts, e?.attempts, i?.attempts, start.retry_after_seconds]
    }
    const wrong = await observe((await register(app)).email)
    expect(wrong).toEqual([
      { outcome: 'invalid', user_id: null, retry_after_seconds: 0 },
      1,
      1,
      1,
      0,
    ])
    for (const address of [email('unknown'), 'İnvalid@example.test', 'a b@x', passwordless]) {
      expect(await observe(address), address).toEqual(wrong)
      expect((await loginStart(app, address, key32())).phc_prefix, address).toBeNull()
    }
    // The empty and the missing address share one normal form, so they share the email counter.
    expect(await observe('')).toEqual(wrong)
    const missing = await observe(null)
    expect(missing).toEqual([wrong[0], 1, 2, 1, 0])
  })

  it('a malformed segment counts as a mismatch after the attempt is counted', async () => {
    const own = await register(app)
    const ip = key32()
    for (const segment of [null, '', `${own.password.segment}=`, own.password.phc]) {
      const r = await loginFinish(app, { email: own.email, segment, ip })
      expect(r.outcome, String(segment)).toBe('invalid')
    }
    expect(await counter(owner, { purpose: 'login_pair', email: own.email, ip })).toMatchObject({
      attempts: 4,
    })
  })

  it('compares the segment exactly: case, last character and trailing whitespace matter', async () => {
    const own = await register(app)
    const segment = own.password.segment
    const letter = segment.search(/[A-Za-z]/)
    expect(letter).toBeGreaterThanOrEqual(0)
    const ch = segment.charAt(letter)
    const flipped =
      segment.slice(0, letter) +
      (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase()) +
      segment.slice(letter + 1)
    const last = segment.slice(0, -1) + (segment.endsWith('A') ? 'B' : 'A')
    const cases: readonly [string, string][] = [
      ['one letter case flipped', flipped],
      ['last character changed', last],
      ['trailing space', `${segment} `],
      ['trailing newline', `${segment}\n`],
      ['leading space', ` ${segment}`],
    ]
    for (const [label, value] of cases) {
      expect(value, label).not.toBe(segment)
      const r = await loginFinish(app, { email: own.email, segment: value, ip: key32() })
      expect(r, label).toEqual({ outcome: 'invalid', user_id: null, retry_after_seconds: 0 })
    }
    expect((await loginFinish(app, { email: own.email, segment, ip: key32() })).outcome).toBe('ok')
  })

  it('rejects wrong-length keys and token hashes with QK010', async () => {
    const sql = 'select * from auth_login_finish($1, $2, $3, $4, $5, $6)'
    const good = (): unknown[] => [user.email, 'x', key32(), key32(), null, null]
    for (const index of [2, 3, 4]) {
      const args = good()
      args[index] = key32().subarray(0, 16)
      expect(await codeOf(app, sql, args), String(index)).toBe(INVALID_ARGUMENT)
    }
    for (const index of [2, 3]) {
      const args = good()
      args[index] = null
      expect(await codeOf(app, sql, args), String(index)).toBe(INVALID_ARGUMENT)
    }
    const startSql = 'select * from auth_login_start($1, $2)'
    expect(await codeOf(app, startSql, [user.email, key32().subarray(1)])).toBe(INVALID_ARGUMENT)
    expect(await codeOf(app, startSql, [user.email, null])).toBe(INVALID_ARGUMENT)
  })

  it('revokes the presented session on success and leaves it on failure', async () => {
    const own = await register(app)
    const login = (segment: string, token: Buffer): ReturnType<typeof loginFinish> =>
      loginFinish(app, { email: own.email, segment, ip: key32(), token, presented: own.token })
    expect((await login(makePhc().segment, key32())).outcome).toBe('invalid')
    expect(await sessionUser(app, own.token)).toHaveLength(1)
    const next = key32()
    expect((await login(own.password.segment, next)).outcome).toBe('ok')
    expect(await sessionUser(app, own.token)).toEqual([])
    expect(await sessionUser(app, next)).toHaveLength(1)
  })

  it('replaces the hash on success only with a valid rehash', async () => {
    const own = await register(app)
    const login = (segment: string, rehash: string): ReturnType<typeof loginFinish> =>
      loginFinish(app, { email: own.email, segment, ip: key32(), rehash })
    const invalidRehash = `${makePhc().phc}=`
    expect((await login(own.password.segment, invalidRehash)).outcome).toBe('ok')
    expect((await userRow(own.email))[0]?.password_hash).toBe(own.password.phc)
    const stronger = makePhc('m=131072,t=4,p=4')
    expect((await login(own.password.segment, stronger.phc)).outcome).toBe('ok')
    expect((await userRow(own.email))[0]?.password_hash).toBe(stronger.phc)
    expect((await login(own.password.segment, '')).outcome).toBe('invalid')
    expect((await login(stronger.segment, '')).outcome).toBe('ok')
  })

  it('auth_login_start never writes', async () => {
    const snapshot = async (): Promise<unknown> =>
      (
        await owner.query(
          `select (select count(*)::int from auth_throttle) as throttle,
                  (select count(*)::int from app_session) as sessions,
                  (select count(*)::int from app_user) as users,
                  (select max(last_login_at) from app_user) as last_login,
                  (select max(last_seen_at) from app_session) as last_seen,
                  (select sum(attempts)::int from auth_throttle) as attempts`,
        )
      ).rows
    const before = await snapshot()
    for (const address of [user.email, email('nobody'), 'bad address', null]) {
      await loginStart(app, address, key32())
    }
    expect(await snapshot()).toEqual(before)
  })
})

describe('sessions (group 8)', () => {
  it('a session lasts 30 days from its creation; the caller cannot choose', async () => {
    const user = await register(app)
    const r = await owner.query<{ lifetime: string; drift_ok: boolean }>(
      `select (expires_at - created_at)::text as lifetime,
              abs(extract(epoch from expires_at - (now() + interval '30 days'))) < 60 as drift_ok
         from app_session where token_hash = $1`,
      [user.token],
    )
    expect(r.rows).toEqual([{ lifetime: '30 days', drift_ok: true }])
    const [row] = await sessionUser(app, user.token)
    expect(Math.abs((row?.expires_at.getTime() ?? 0) - Date.now() - 30 * 86_400_000)).toBeLessThan(
      60_000,
    )
  })

  it('revoked, expired, idle and unknown tokens return no row; revoke is idempotent', async () => {
    const revoked = await register(app)
    await app.query('select auth_session_revoke($1)', [revoked.token])
    const first = await owner.query<{ revoked_at: Date }>(
      'select revoked_at from app_session where token_hash = $1',
      [revoked.token],
    )
    await app.query('select auth_session_revoke($1)', [revoked.token])
    const second = await owner.query<{ revoked_at: Date }>(
      'select revoked_at from app_session where token_hash = $1',
      [revoked.token],
    )
    expect(first.rows[0]?.revoked_at).toBeInstanceOf(Date)
    expect(second.rows).toEqual(first.rows)
    expect(await sessionUser(app, revoked.token)).toEqual([])
    await app.query('select auth_session_revoke($1)', [key32()])

    const expired = await register(app)
    await owner.query(
      `update app_session set expires_at = now() - interval '1 second' where token_hash = $1`,
      [expired.token],
    )
    expect(await sessionUser(app, expired.token)).toEqual([])

    const idle = await register(app)
    await owner.query(
      `update app_session set last_seen_at = now() - interval '7 days 1 minute'
        where token_hash = $1`,
      [idle.token],
    )
    expect(await sessionUser(app, idle.token)).toEqual([])
    await owner.query(
      `update app_session set last_seen_at = now() - interval '6 days 23 hours'
        where token_hash = $1`,
      [idle.token],
    )
    expect(await sessionUser(app, idle.token)).toHaveLength(1)

    expect(await sessionUser(app, key32())).toEqual([])
  })

  it('last_seen_at moves only when it is older than one hour', async () => {
    const user = await register(app)
    const lastSeen = async (): Promise<Date | undefined> =>
      (
        await owner.query<{ t: Date }>(
          'select last_seen_at as t from app_session where token_hash = $1',
          [user.token],
        )
      ).rows[0]?.t
    await owner.query(
      `update app_session set last_seen_at = now() - interval '30 minutes' where token_hash = $1`,
      [user.token],
    )
    const recent = await lastSeen()
    await sessionUser(app, user.token)
    expect(await lastSeen()).toEqual(recent)
    await owner.query(
      `update app_session set last_seen_at = now() - interval '2 hours' where token_hash = $1`,
      [user.token],
    )
    await sessionUser(app, user.token)
    expect(Date.now() - ((await lastSeen())?.getTime() ?? 0)).toBeLessThan(60_000)
  })

  it('a token returns only its own user', async () => {
    const a = await register(app, { name: 'Kişi A' })
    const b = await register(app, { name: 'Kişi B' })
    expect(await sessionUser(app, b.token)).toEqual([
      expect.objectContaining({ user_id: b.result.user_id, display_name: 'Kişi B' }),
    ])
    expect(await sessionUser(app, a.token)).toEqual([
      expect.objectContaining({ user_id: a.result.user_id, display_name: 'Kişi A' }),
    ])
  })

  it('rejects wrong-length token hashes with QK010', async () => {
    for (const sql of ['select * from auth_session_user($1)', 'select auth_session_revoke($1)']) {
      expect(await codeOf(app, sql, [key32().subarray(0, 31)]), sql).toBe(INVALID_ARGUMENT)
      expect(await codeOf(app, sql, [null]), sql).toBe(INVALID_ARGUMENT)
    }
  })
})
