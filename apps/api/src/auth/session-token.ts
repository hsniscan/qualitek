// Session tokens and the session cookie (decision 0010 §4). The browser holds the random token;
// the database holds only its SHA-256.
import { createHash, randomBytes } from 'node:crypto'

export const SESSION_TOKEN_BYTES = 32
/** 30 days, the session's longest life. */
export const SESSION_MAX_AGE_SECONDS = 2_592_000

const COOKIE_VALUE = /^[A-Za-z0-9_-]{43}$/

export interface SessionToken {
  /** The cookie value: 32 random bytes, base64url, 43 characters. */
  readonly value: string
  /** SHA-256 of the raw 32 bytes: what the database stores. */
  readonly hash: Buffer
}

const sha256 = (bytes: Buffer): Buffer => createHash('sha256').update(bytes).digest()

export function newSessionToken(): SessionToken {
  const raw = randomBytes(SESSION_TOKEN_BYTES)
  return { value: raw.toString('base64url'), hash: sha256(raw) }
}

/**
 * The stored key of a presented cookie, or null (no database call) when it is not a token in its
 * one canonical spelling: 43 characters carry 258 bits for 256, so three other spellings decode to
 * the same bytes; they are refused rather than accepted as the same session.
 */
export function tokenHashFromCookie(value: string | undefined): Buffer | null {
  if (value === undefined || !COOKIE_VALUE.test(value)) return null
  const raw = Buffer.from(value, 'base64url')
  if (raw.toString('base64url') !== value) return null
  return sha256(raw)
}

export interface CookieSettings {
  readonly name: '__Host-qk_session' | 'qk_session'
  readonly secure: boolean
}

/** https: `__Host-qk_session` with Secure; http: `qk_session` without (the server warns at boot). */
export function cookieSettings(appOrigin: string): CookieSettings {
  return appOrigin.startsWith('https:')
    ? { name: '__Host-qk_session', secure: true }
    : { name: 'qk_session', secure: false }
}

function serialise(settings: CookieSettings, value: string, maxAge: number): string {
  const parts = [
    `${settings.name}=${value}`,
    `Max-Age=${String(maxAge)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
  ]
  return (settings.secure ? [...parts, 'Secure'] : parts).join('; ')
}

/** Set-Cookie value for a new session. No Domain attribute, ever. */
export const sessionCookie = (settings: CookieSettings, value: string): string =>
  serialise(settings, value, SESSION_MAX_AGE_SECONDS)

/** Set-Cookie value that removes the session cookie, with the same attributes. */
export const clearSessionCookie = (settings: CookieSettings): string => serialise(settings, '', 0)
