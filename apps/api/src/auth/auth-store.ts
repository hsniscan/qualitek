// The six login functions of 0007_auth.sql, called with parameterised queries only. Each call is
// its own autocommit statement on the shared pool, never part of a wider transaction: the
// throttle counters must be committed whatever happens next (decision 0010, "Kabul edilen risk").
import type pg from 'pg'
import { LOCALES, type Locale } from './validation.ts'

export interface RegisterArgs {
  readonly email: string
  readonly displayName: string
  readonly locale: Locale
  readonly passwordPhc: string
  readonly tokenHash: Buffer
  readonly ipKey: Buffer
  readonly presentedTokenHash: Buffer | null
}

export type RegisterResult =
  | { readonly outcome: 'created'; readonly userId: string }
  | { readonly outcome: 'email_taken' }
  | { readonly outcome: 'throttled'; readonly retryAfterSeconds: number }

export interface RegisterStartResult {
  /** Seconds until the address key may register again; 0 when it may now. */
  readonly retryAfterSeconds: number
}

export interface LoginStartResult {
  /** The stored PHC up to its last '$', or null for an unknown address. */
  readonly phcPrefix: string | null
  readonly retryAfterSeconds: number
}

export interface LoginFinishArgs {
  readonly email: string
  readonly hashSegment: string
  readonly ipKey: Buffer
  readonly tokenHash: Buffer
  readonly presentedTokenHash: Buffer | null
  readonly rehashPhc: string | null
}

export type LoginFinishResult =
  | { readonly outcome: 'ok'; readonly userId: string }
  | { readonly outcome: 'invalid' }
  | { readonly outcome: 'throttled'; readonly retryAfterSeconds: number }

export interface SessionUser {
  readonly userId: string
  readonly email: string
  readonly displayName: string
  readonly locale: Locale
  readonly expiresAt: Date
}

export interface AuthStore {
  /** Read-only pre-check before hashing; register() still enforces the limit itself. */
  readonly registerStart: (ipKey: Buffer) => Promise<RegisterStartResult>
  /**
   * Whether auth_register would accept the display name: qualitek_label_ok on the name with ASCII
   * spaces trimmed, at most 100 code points (the same test as 0007). Asked before the password is
   * hashed, because a refused name rolls back auth_register before its throttle counts it.
   */
  readonly displayNameOk: (displayName: string) => Promise<boolean>
  readonly register: (args: RegisterArgs) => Promise<RegisterResult>
  readonly loginStart: (email: string, ipKey: Buffer) => Promise<LoginStartResult>
  readonly loginFinish: (args: LoginFinishArgs) => Promise<LoginFinishResult>
  readonly sessionUser: (tokenHash: Buffer) => Promise<SessionUser | null>
  readonly revokeSession: (tokenHash: Buffer) => Promise<void>
}

/** The pool's query method: enough for autocommit calls, and easy to fake. */
export type Queryable = Pick<pg.Pool, 'query'>

interface OutcomeRow {
  readonly outcome: string
  readonly user_id: string | null
  readonly retry_after_seconds: number
}

interface SessionRow {
  readonly user_id: string
  readonly email: string
  readonly display_name: string
  readonly locale: string
  readonly expires_at: Date
}

/** A row the functions always return; its absence is a broken contract, not a user error. */
function single<T>(rows: readonly T[], name: string): T {
  const row = rows[0]
  if (row === undefined) throw new Error(`${name} returned no row`)
  return row
}

/** A throttle answer always carries a positive wait, whatever the row says. */
const throttled = (row: OutcomeRow): { outcome: 'throttled'; retryAfterSeconds: number } => ({
  outcome: 'throttled',
  retryAfterSeconds: Math.max(1, Math.ceil(row.retry_after_seconds)),
})

const unknownOutcome = (name: string): Error => new Error(`${name} returned an unknown outcome`)

function registerResult(row: OutcomeRow): RegisterResult {
  if (row.outcome === 'created' && row.user_id !== null) {
    return { outcome: 'created', userId: row.user_id }
  }
  if (row.outcome === 'email_taken') return { outcome: 'email_taken' }
  if (row.outcome === 'throttled') return throttled(row)
  throw unknownOutcome('auth_register')
}

function loginFinishResult(row: OutcomeRow): LoginFinishResult {
  if (row.outcome === 'ok' && row.user_id !== null) return { outcome: 'ok', userId: row.user_id }
  if (row.outcome === 'invalid') return { outcome: 'invalid' }
  if (row.outcome === 'throttled') return throttled(row)
  throw unknownOutcome('auth_login_finish')
}

/** app_user.locale is constrained to tr and en; anything else is a broken contract. */
function localeOf(value: string): Locale {
  const found = LOCALES.find((locale) => locale === value)
  if (found === undefined) throw new Error('auth_session_user returned an unknown locale')
  return found
}

export function createPgAuthStore(db: Queryable): AuthStore {
  return {
    registerStart: async (ipKey) => {
      const { rows } = await db.query<{ retry_after_seconds: number }>(
        'select retry_after_seconds from public.auth_register_start($1)',
        [ipKey],
      )
      return { retryAfterSeconds: single(rows, 'auth_register_start').retry_after_seconds }
    },

    displayNameOk: async (displayName) => {
      const { rows } = await db.query<{ ok: boolean | null }>(
        `select public.qualitek_label_ok(pg_catalog.btrim($1, ' '), 100) as ok`,
        [displayName],
      )
      return single(rows, 'qualitek_label_ok').ok === true
    },

    register: async (a) => {
      const { rows } = await db.query<OutcomeRow>(
        'select outcome, user_id, retry_after_seconds from public.auth_register($1, $2, $3, $4, $5, $6, $7)',
        [
          a.email,
          a.displayName,
          a.locale,
          a.passwordPhc,
          a.tokenHash,
          a.ipKey,
          a.presentedTokenHash,
        ],
      )
      return registerResult(single(rows, 'auth_register'))
    },

    loginStart: async (email, ipKey) => {
      const { rows } = await db.query<{ phc_prefix: string | null; retry_after_seconds: number }>(
        'select phc_prefix, retry_after_seconds from public.auth_login_start($1, $2)',
        [email, ipKey],
      )
      const row = single(rows, 'auth_login_start')
      return { phcPrefix: row.phc_prefix, retryAfterSeconds: row.retry_after_seconds }
    },

    loginFinish: async (a) => {
      const { rows } = await db.query<OutcomeRow>(
        'select outcome, user_id, retry_after_seconds from public.auth_login_finish($1, $2, $3, $4, $5, $6)',
        [a.email, a.hashSegment, a.ipKey, a.tokenHash, a.presentedTokenHash, a.rehashPhc],
      )
      return loginFinishResult(single(rows, 'auth_login_finish'))
    },

    sessionUser: async (tokenHash) => {
      const { rows } = await db.query<SessionRow>(
        'select user_id, email, display_name, locale, expires_at from public.auth_session_user($1)',
        [tokenHash],
      )
      const row = rows[0]
      if (row === undefined) return null
      return {
        userId: row.user_id,
        email: row.email,
        displayName: row.display_name,
        locale: localeOf(row.locale),
        expiresAt: row.expires_at,
      }
    },

    revokeSession: async (tokenHash) => {
      await db.query('select public.auth_session_revoke($1)', [tokenHash])
    },
  }
}
