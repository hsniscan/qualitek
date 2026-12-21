// The attempt limits of the login functions (decision 0010 §6): three counters whose keys the
// database derives itself (pair: address and address key, 5 in 15 minutes; email: address only,
// 100 in an hour; address key: 100 failures in 15 minutes), the order in which they stop an
// attempt, and their behaviour under concurrent calls. Counters are read and moved by the owner.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  asciiStoredKey,
  counter,
  email,
  key32,
  loginFinish,
  loginStart,
  makePhc,
  register,
  setCounter,
  storedKey,
} from './helpers/auth.ts'
import type { CounterKey } from './helpers/auth.ts'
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

const pairOf = (address: string, ip: Buffer): CounterKey => ({
  purpose: 'login_pair',
  email: address,
  ip,
})
const emailOf = (address: string): CounterKey => ({ purpose: 'login_email', email: address })
const ipOf = (ip: Buffer): CounterKey => ({ purpose: 'login_ip', key: ip })

async function attemptsOf(c: CounterKey): Promise<number | undefined> {
  return (await counter(owner, c))?.attempts
}

async function sessionCount(userId: string | null): Promise<number> {
  const r = await owner.query<{ n: number }>(
    'select count(*)::int as n from app_session where user_id = $1',
    [userId],
  )
  return r.rows[0]?.n ?? -1
}

describe('the database derives the counter keys (group 6b)', () => {
  it('pair and email keys follow the documented formula; the caller passes no pair key', async () => {
    const user = await register(app)
    const ip = key32()
    await loginFinish(app, { email: user.email, segment: makePhc().segment, ip })
    for (const c of [pairOf(user.email, ip), emailOf(user.email), ipOf(ip)]) {
      expect(await storedKey(owner, c), c.purpose).toEqual(asciiStoredKey(c))
      expect(await attemptsOf(c), c.purpose).toBe(1)
    }
  })

  it('case and space variants of one address share one pair counter and one email counter', async () => {
    const tag = key32().toString('hex').slice(0, 8)
    const variants = [`Victim.${tag}@x`, `VICTIM.${tag}@X`, ` victim.${tag}@x `]
    const ip = key32()
    for (const address of variants) {
      const r = await loginFinish(app, { email: address, segment: makePhc().segment, ip })
      expect(r.outcome, address).toBe('invalid')
    }
    const normal = `victim.${tag}@x`
    expect(await attemptsOf(pairOf(normal, ip))).toBe(3)
    expect(await attemptsOf(emailOf(normal))).toBe(3)
    for (const address of variants) {
      expect(await storedKey(owner, emailOf(address))).toEqual(asciiStoredKey(emailOf(normal)))
    }
    // Two more through any variant lock the pair for all of them.
    for (const address of variants.slice(0, 2)) {
      await loginFinish(app, { email: address, segment: makePhc().segment, ip })
    }
    for (const address of variants) {
      expect((await loginStart(app, address, ip)).retry_after_seconds, address).toBeGreaterThan(0)
      const r = await loginFinish(app, { email: address, segment: makePhc().segment, ip })
      expect(r.outcome, address).toBe('throttled')
    }
  })
})

describe('pair and address limits (group 6c)', () => {
  it('the 6th attempt in the window is throttled without comparison, even when correct', async () => {
    const user = await register(app)
    const ip = key32()
    for (let i = 0; i < 5; i += 1) {
      const r = await loginFinish(app, { email: user.email, segment: makePhc().segment, ip })
      expect(r.outcome).toBe('invalid')
    }
    expect((await loginStart(app, user.email, ip)).retry_after_seconds).toBeGreaterThan(0)
    const sessions = await sessionCount(user.result.user_id)
    const sixth = await loginFinish(app, { email: user.email, segment: user.password.segment, ip })
    expect(sixth.outcome).toBe('throttled')
    expect(sixth.user_id).toBeNull()
    expect(sixth.retry_after_seconds).toBeGreaterThan(0)
    expect(sixth.retry_after_seconds).toBeLessThanOrEqual(900)
    expect(await sessionCount(user.result.user_id)).toBe(sessions)
    expect(await attemptsOf(pairOf(user.email, ip))).toBe(6)
    // A call stopped by the pair reaches neither the email counter nor the address counter.
    expect(await attemptsOf(emailOf(user.email))).toBe(5)
    expect(await attemptsOf(ipOf(ip))).toBe(5)
    // Another address key is a fresh pair.
    const other = await loginFinish(app, {
      email: user.email,
      segment: user.password.segment,
      ip: key32(),
    })
    expect(other.outcome).toBe('ok')
  })

  it('the address locks after 100 failures in the window, through the increment path', async () => {
    const user = await register(app)
    const ip = key32()
    await setCounter(owner, ipOf(ip), 99)
    expect((await loginStart(app, user.email, ip)).retry_after_seconds).toBe(0)
    const hundredth = await loginFinish(app, { email: user.email, segment: makePhc().segment, ip })
    expect(hundredth.outcome).toBe('invalid')
    expect(await attemptsOf(ipOf(ip))).toBe(100)
    expect((await loginStart(app, email('other'), ip)).retry_after_seconds).toBeGreaterThan(0)
    const correct = await loginFinish(app, {
      email: user.email,
      segment: user.password.segment,
      ip,
    })
    expect(correct.outcome).toBe('throttled')
    expect(correct.retry_after_seconds).toBeGreaterThan(0)
    expect(correct.retry_after_seconds).toBeLessThanOrEqual(900)
  })

  it('windows expire: an old pair or address window starts over', async () => {
    const user = await register(app)
    const ip = key32()
    const pair = pairOf(user.email, ip)
    await setCounter(owner, pair, 9, '16 minutes')
    await setCounter(owner, ipOf(ip), 500, '16 minutes')
    expect(await loginStart(app, user.email, ip)).toMatchObject({ retry_after_seconds: 0 })
    const wrong = await loginFinish(app, { email: user.email, segment: 'x', ip })
    expect(wrong.outcome).toBe('invalid')
    expect(await attemptsOf(pair)).toBe(1)
    expect(await attemptsOf(ipOf(ip))).toBe(1)
    // Inside the window the same counts lock.
    await setCounter(owner, pair, 5, '14 minutes')
    const locked = await loginStart(app, user.email, ip)
    expect(locked.retry_after_seconds).toBeGreaterThan(0)
    expect(locked.retry_after_seconds).toBeLessThanOrEqual(60)
    const ok = await loginFinish(app, { email: user.email, segment: user.password.segment, ip })
    expect(ok.outcome).toBe('throttled')
  })
})

describe('the email limit (group 6d)', () => {
  it('300 attempts on one address with a new address key each: 100 compared, then throttled', async () => {
    const victim = await register(app)
    const outcomes: string[] = []
    for (let i = 0; i < 300; i += 1) {
      const r = await loginFinish(app, {
        email: victim.email,
        segment: makePhc().segment,
        ip: key32(),
      })
      outcomes.push(r.outcome)
    }
    expect(outcomes.slice(0, 100).every((o) => o === 'invalid')).toBe(true)
    expect(outcomes.slice(100).every((o) => o === 'throttled')).toBe(true)
    expect(await attemptsOf(emailOf(victim.email))).toBe(300)
    // The correct segment from yet another address key is still throttled, with no session.
    const sessions = await sessionCount(victim.result.user_id)
    const ip = key32()
    const start = await loginStart(app, victim.email, ip)
    expect(start.retry_after_seconds).toBeGreaterThan(0)
    expect(start.retry_after_seconds).toBeLessThanOrEqual(3600)
    const right = await loginFinish(app, {
      email: victim.email,
      segment: victim.password.segment,
      ip,
    })
    expect(right.outcome).toBe('throttled')
    expect(right.retry_after_seconds).toBeGreaterThan(0)
    expect(right.retry_after_seconds).toBeLessThanOrEqual(3600)
    expect(await sessionCount(victim.result.user_id)).toBe(sessions)
    // An unknown address is limited the same way.
    const unknown = email('unknown')
    await setCounter(owner, emailOf(unknown), 100)
    const r = await loginFinish(app, { email: unknown, segment: makePhc().segment, ip: key32() })
    expect(r.outcome).toBe('throttled')
  })

  it('the email counter resets on a successful login and expires after an hour', async () => {
    const user = await register(app)
    await setCounter(owner, emailOf(user.email), 60)
    const ok = await loginFinish(app, {
      email: user.email,
      segment: user.password.segment,
      ip: key32(),
    })
    expect(ok.outcome).toBe('ok')
    expect(await attemptsOf(emailOf(user.email))).toBe(0)

    await setCounter(owner, emailOf(user.email), 100, '59 minutes')
    const locked = await loginStart(app, user.email, key32())
    expect(locked.retry_after_seconds).toBeGreaterThan(0)
    expect(locked.retry_after_seconds).toBeLessThanOrEqual(60)

    await setCounter(owner, emailOf(user.email), 100, '61 minutes')
    expect((await loginStart(app, user.email, key32())).retry_after_seconds).toBe(0)
    const wrong = await loginFinish(app, {
      email: user.email,
      segment: makePhc().segment,
      ip: key32(),
    })
    expect(wrong.outcome).toBe('invalid')
    expect(await attemptsOf(emailOf(user.email))).toBe(1)
  })

  it('a single address key cannot lock the email counter within an hour', async () => {
    // One address key reaches the comparison at most 5 times per 15-minute pair window, so at
    // most 60 / 15 * 5 = 20 times an hour; the email limit is 100 an hour. The pair lock fires
    // first every time and a call it stops does not count against the email.
    const user = await register(app)
    const ip = key32()
    for (let round = 1; round <= 4; round += 1) {
      for (let i = 0; i < 5; i += 1) {
        const r = await loginFinish(app, { email: user.email, segment: makePhc().segment, ip })
        expect(r.outcome, `round ${String(round)}`).toBe('invalid')
      }
      for (let i = 0; i < 10; i += 1) {
        const r = await loginFinish(app, { email: user.email, segment: makePhc().segment, ip })
        expect(r.outcome).toBe('throttled')
        expect(r.retry_after_seconds).toBeLessThanOrEqual(900)
      }
      expect(await attemptsOf(emailOf(user.email))).toBe(5 * round)
      // The next pair window: move the pair's start back, the email window stays inside the hour.
      await setCounter(owner, pairOf(user.email, ip), 15, '16 minutes')
    }
    expect(await attemptsOf(emailOf(user.email))).toBe(20)
    // The owner of the account still gets in from another address.
    const ok = await loginFinish(app, {
      email: user.email,
      segment: user.password.segment,
      ip: key32(),
    })
    expect(ok.outcome).toBe('ok')
  })
})

describe('concurrency (group 7)', () => {
  async function inParallel<T>(
    n: number,
    body: (client: pg.Client, i: number) => Promise<T>,
  ): Promise<T[]> {
    const clients = await Promise.all(Array.from({ length: n }, () => db.app()))
    try {
      return await Promise.all(clients.map((c, i) => body(c, i)))
    } finally {
      await Promise.all(clients.map((c) => c.end()))
    }
  }

  it('20 parallel wrong attempts from one address key: 5 compared, 15 throttled', async () => {
    const user = await register(app)
    const ip = key32()
    const results = await inParallel(20, (c) =>
      loginFinish(c, { email: user.email, segment: makePhc().segment, ip }),
    )
    const outcomes = results.map((r) => r.outcome)
    expect(outcomes.filter((o) => o === 'invalid')).toHaveLength(5)
    expect(outcomes.filter((o) => o === 'throttled')).toHaveLength(15)
    expect(await attemptsOf(pairOf(user.email, ip))).toBe(20)
    expect(await attemptsOf(emailOf(user.email))).toBe(5)
    expect(await attemptsOf(ipOf(ip))).toBe(5)
  })

  it('20 parallel wrong attempts from 20 address keys: all compared, no deadlock', async () => {
    const user = await register(app)
    const ips = Array.from({ length: 20 }, () => key32())
    const results = await inParallel(20, (c, i) =>
      loginFinish(c, { email: user.email, segment: makePhc().segment, ip: ips[i] ?? key32() }),
    )
    expect(results.map((r) => r.outcome)).toEqual(Array.from({ length: 20 }, () => 'invalid'))
    expect(await attemptsOf(emailOf(user.email))).toBe(20)
    for (const ip of ips) expect(await attemptsOf(pairOf(user.email, ip))).toBe(1)
  })

  it('20 parallel correct attempts are counted one by one: each success resets the counters', async () => {
    const user = await register(app)
    const ip = key32()
    const results = await inParallel(20, (c) =>
      loginFinish(c, { email: user.email, segment: user.password.segment, ip }),
    )
    expect(results.every((r) => r.outcome === 'ok')).toBe(true)
    expect(await sessionCount(user.result.user_id)).toBe(21)
    expect(await attemptsOf(pairOf(user.email, ip))).toBe(0)
    expect(await attemptsOf(emailOf(user.email))).toBe(0)
  })
})
