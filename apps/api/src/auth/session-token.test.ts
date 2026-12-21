import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  SESSION_MAX_AGE_SECONDS,
  clearSessionCookie,
  cookieSettings,
  newSessionToken,
  sessionCookie,
  tokenHashFromCookie,
} from './session-token.ts'

describe('session tokens', () => {
  it('is 32 random bytes as 43 base64url characters; the stored key is SHA-256 of the raw bytes', () => {
    const token = newSessionToken()
    const raw = Buffer.from(token.value, 'base64url')

    expect(token.value).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(raw).toHaveLength(32)
    expect(token.hash.equals(createHash('sha256').update(raw).digest())).toBe(true)
    expect(tokenHashFromCookie(token.value)?.equals(token.hash)).toBe(true)
    expect(newSessionToken().value).not.toBe(token.value)
  })

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['42 characters', 'A'.repeat(42)],
    ['44 characters', 'A'.repeat(44)],
    ['standard base64 alphabet', `${'A'.repeat(42)}+`],
    ['padding', `${'A'.repeat(42)}=`],
    ['spaces', ` ${'A'.repeat(42)}`],
  ])('treats a cookie that does not match the pattern (%s) as no session', (_label, value) => {
    expect(tokenHashFromCookie(value)).toBeNull()
  })
})

describe('canonical form (L3)', () => {
  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

  /** The three other spellings of a token: same 32 bytes, different unused low bits at the end. */
  function nonCanonical(value: string): string[] {
    const last = ALPHABET.indexOf(value.slice(-1))
    return [0, 1, 2, 3]
      .filter((bits) => bits !== (last & 3))
      .map((bits) => value.slice(0, -1) + (ALPHABET[(last & ~3) | bits] ?? ''))
  }

  it('rejects the three non-canonical spellings of a valid token', () => {
    for (let i = 0; i < 20; i += 1) {
      const token = newSessionToken()
      const variants = nonCanonical(token.value)
      expect(variants).toHaveLength(3)
      for (const variant of variants) {
        // Same bytes: Node decodes the variant to the very same token.
        expect(
          Buffer.from(variant, 'base64url').equals(Buffer.from(token.value, 'base64url')),
        ).toBe(true)
        expect(tokenHashFromCookie(variant), variant).toBeNull()
      }
      expect(tokenHashFromCookie(token.value)?.equals(token.hash)).toBe(true)
    }
  })
})

describe('session cookie', () => {
  it('uses __Host-qk_session with Secure for an https origin', () => {
    const settings = cookieSettings('https://kalite.example.test')
    const header = sessionCookie(settings, 'TOKEN')

    expect(settings).toEqual({ name: '__Host-qk_session', secure: true })
    expect(header).toBe(
      `__Host-qk_session=TOKEN; Max-Age=${String(SESSION_MAX_AGE_SECONDS)}; Path=/; HttpOnly; SameSite=Lax; Secure`,
    )
    expect(clearSessionCookie(settings)).toBe(
      '__Host-qk_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax; Secure',
    )
  })

  it('uses qk_session without Secure for an http origin, and never a Domain', () => {
    const settings = cookieSettings('http://127.0.0.1:4700')
    const header = sessionCookie(settings, 'TOKEN')

    expect(settings).toEqual({ name: 'qk_session', secure: false })
    expect(header).toBe('qk_session=TOKEN; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax')
    expect(clearSessionCookie(settings)).toBe(
      'qk_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax',
    )
    expect(header).not.toMatch(/domain/i)
  })
})
