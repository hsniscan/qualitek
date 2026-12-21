// Row mapping of the store with a fake query function; the real functions are exercised in
// auth.db.test.ts.
import { describe, expect, it } from 'vitest'
import { createPgAuthStore, type Queryable } from './auth-store.ts'

function fakeDb(
  rows: readonly object[],
): Queryable & { calls: { text: string; values: unknown[] }[] } {
  const calls: { text: string; values: unknown[] }[] = []
  const query = ((text: string, values: unknown[]) => {
    calls.push({ text, values })
    return Promise.resolve({ rows })
  }) as unknown as Queryable['query']
  return { query, calls }
}

const KEY = Buffer.alloc(32, 1)
const finishArgs = {
  email: 'a@b',
  hashSegment: 'x'.repeat(43),
  ipKey: KEY,
  tokenHash: KEY,
  presentedTokenHash: null,
  rehashPhc: null,
}

describe('createPgAuthStore', () => {
  it('maps the outcomes of auth_login_finish', async () => {
    const id = '0190a000-0000-7000-8000-000000000001'
    await expect(
      createPgAuthStore(
        fakeDb([{ outcome: 'ok', user_id: id, retry_after_seconds: 0 }]),
      ).loginFinish(finishArgs),
    ).resolves.toEqual({ outcome: 'ok', userId: id })
    await expect(
      createPgAuthStore(
        fakeDb([{ outcome: 'invalid', user_id: null, retry_after_seconds: 0 }]),
      ).loginFinish(finishArgs),
    ).resolves.toEqual({ outcome: 'invalid' })
    // A throttle answer always carries a positive wait.
    await expect(
      createPgAuthStore(
        fakeDb([{ outcome: 'throttled', user_id: null, retry_after_seconds: 0 }]),
      ).loginFinish(finishArgs),
    ).resolves.toEqual({ outcome: 'throttled', retryAfterSeconds: 1 })
  })

  it('rejects an unknown outcome or a missing row instead of guessing', async () => {
    await expect(
      createPgAuthStore(
        fakeDb([{ outcome: 'maybe', user_id: null, retry_after_seconds: 0 }]),
      ).loginFinish(finishArgs),
    ).rejects.toThrow('unknown outcome')
    await expect(createPgAuthStore(fakeDb([])).loginStart('a@b', KEY)).rejects.toThrow('no row')
  })

  it('maps the session row and accepts only the locales tr and en', async () => {
    const row = {
      user_id: 'u',
      email: 'a@b',
      display_name: 'Ad',
      locale: 'en',
      expires_at: new Date(0),
    }
    await expect(createPgAuthStore(fakeDb([row])).sessionUser(KEY)).resolves.toEqual({
      userId: 'u',
      email: 'a@b',
      displayName: 'Ad',
      locale: 'en',
      expiresAt: new Date(0),
    })
    await expect(createPgAuthStore(fakeDb([])).sessionUser(KEY)).resolves.toBeNull()
    await expect(
      createPgAuthStore(fakeDb([{ ...row, locale: 'de' }])).sessionUser(KEY),
    ).rejects.toThrow('unknown locale')
  })

  it('maps auth_register_start to the wait in seconds (0 when registration is open)', async () => {
    const open = fakeDb([{ retry_after_seconds: 0 }])
    await expect(createPgAuthStore(open).registerStart(KEY)).resolves.toEqual({
      retryAfterSeconds: 0,
    })
    expect(open.calls).toEqual([
      { text: 'select retry_after_seconds from public.auth_register_start($1)', values: [KEY] },
    ])
    await expect(
      createPgAuthStore(fakeDb([{ retry_after_seconds: 1800 }])).registerStart(KEY),
    ).resolves.toEqual({ retryAfterSeconds: 1800 })
    await expect(createPgAuthStore(fakeDb([])).registerStart(KEY)).rejects.toThrow('no row')
  })

  it('calls the functions schema-qualified with parameters only', async () => {
    const db = fakeDb([])
    await createPgAuthStore(db).revokeSession(KEY)
    expect(db.calls).toEqual([{ text: 'select public.auth_session_revoke($1)', values: [KEY] }])
  })
})
