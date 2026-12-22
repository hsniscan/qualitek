// Helpers for the login function tests (decision 0010). Every value is made up (rule 9).
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type pg from 'pg'

/** The six functions the application role may run, with their identity arguments. */
export const AUTH_FUNCTIONS: Readonly<Record<string, string>> = {
  auth_register_start: 'p_ip_key bytea',
  auth_register:
    'p_email text, p_display_name text, p_locale text, p_password_phc text, p_token_hash bytea, ' +
    'p_ip_key bytea, p_presented_token_hash bytea',
  auth_login_start: 'p_email text, p_ip_key bytea',
  auth_login_finish:
    'p_email text, p_hash_segment text, p_ip_key bytea, p_token_hash bytea, ' +
    'p_presented_token_hash bytea, p_rehash_phc text',
  auth_session_user: 'p_token_hash bytea',
  auth_session_revoke: 'p_token_hash bytea',
}

/** Raised by the functions for an invalid argument (db/migrations/README.md). */
export const INVALID_ARGUMENT = 'QK010'

// The display-name rule lives in src/auth-rules.ts so the API uses the very same code.
export {
  DISPLAY_NAME_FORBIDDEN,
  DISPLAY_NAME_LETTER_OR_DIGIT,
  displayNameAccepted,
  trimDisplayName,
} from '../../src/auth-rules.ts'

/** A random 32-byte value: a token hash or an address key. */
export const key32 = (): Buffer => randomBytes(32)

const b64 = (bytes: Buffer): string => bytes.toString('base64').replace(/=+$/, '')

export interface Phc {
  /** The full PHC string the caller stores. */
  readonly phc: string
  /** Everything up to and including the last '$'. */
  readonly prefix: string
  /** The hash part, 43 characters. */
  readonly segment: string
}

/** A well-formed argon2id PHC string with random salt and hash. */
export function makePhc(params = 'm=65536,t=3,p=4'): Phc {
  const prefix = `$argon2id$v=19$${params}$${b64(randomBytes(16))}$`
  const segment = b64(randomBytes(32))
  return { phc: prefix + segment, prefix, segment }
}

/** A unique made-up address. */
export const email = (label = 'user'): string => `${label}.${randomUUID().slice(0, 8)}@example.test`

/** A counter, named the way the functions derive it. */
export type CounterKey =
  | { readonly purpose: 'register' | 'login_ip' | 'invite_miss'; readonly key: Buffer }
  | { readonly purpose: 'login_pair'; readonly email: string | null; readonly ip: Buffer }
  | { readonly purpose: 'login_email'; readonly email: string | null }

/**
 * The stored key of a counter, computed by the owner with built-in functions only (never the
 * migration's helpers), so a change of the derivation in the migration fails the tests. The
 * address is normalised as in the functions: lower(btrim(coalesce(email, ''))).
 */
export async function storedKey(owner: pg.ClientBase, c: CounterKey): Promise<Buffer> {
  const normal = `pg_catalog.convert_to(pg_catalog.lower(pg_catalog.btrim(coalesce($2::text, ''))), 'UTF8')`
  const sql =
    c.purpose === 'login_pair'
      ? `select sha256(convert_to($1 || ':', 'UTF8') || sha256(${normal} || $3::bytea)) as k`
      : c.purpose === 'login_email'
        ? `select sha256(convert_to($1 || ':', 'UTF8') || sha256(${normal})) as k`
        : `select sha256(convert_to($1 || ':', 'UTF8') || $2::bytea) as k`
  const values =
    c.purpose === 'login_pair'
      ? [c.purpose, c.email, c.ip]
      : c.purpose === 'login_email'
        ? [c.purpose, c.email]
        : [c.purpose, c.key]
  const r = await owner.query<{ k: Buffer }>(sql, values)
  const key = r.rows[0]?.k
  if (key === undefined) throw new Error('storedKey returned no row')
  return key
}

/** The same derivation in JavaScript, for addresses whose normal form is plain ASCII. */
export function asciiStoredKey(c: CounterKey): Buffer {
  const normal = (address: string | null): Buffer =>
    Buffer.from(
      (address ?? '').replace(/^ +| +$/g, '').replace(/[A-Z]/g, (ch) => ch.toLowerCase()),
      'utf8',
    )
  const sha = (...parts: Buffer[]): Buffer => {
    const h = createHash('sha256')
    for (const part of parts) h.update(part)
    return h.digest()
  }
  const prefix = Buffer.from(`${c.purpose}:`, 'utf8')
  if (c.purpose === 'login_pair') return sha(prefix, sha(normal(c.email), c.ip))
  if (c.purpose === 'login_email') return sha(prefix, sha(normal(c.email)))
  return sha(prefix, c.key)
}

export interface Outcome {
  readonly outcome: string
  readonly user_id: string | null
  readonly retry_after_seconds: number
}

export interface Registration {
  readonly email: string
  readonly password: Phc
  readonly token: Buffer
  readonly result: Outcome
}

/** Calls auth_register with fresh values unless given; returns what it used and the result. */
export async function register(
  client: pg.ClientBase,
  over: Partial<{
    email: string
    password: Phc
    token: Buffer
    ip: Buffer
    name: string
    presented: Buffer | null
  }> = {},
): Promise<Registration> {
  const address = over.email ?? email()
  const password = over.password ?? makePhc()
  const token = over.token ?? key32()
  const r = await client.query<Outcome>('select * from auth_register($1, $2, $3, $4, $5, $6, $7)', [
    address,
    over.name ?? 'Test Kişi',
    'tr',
    password.phc,
    token,
    over.ip ?? key32(),
    over.presented ?? null,
  ])
  const result = r.rows[0]
  if (result === undefined) throw new Error('auth_register returned no row')
  return { email: address, password, token, result }
}

/** Seconds auth_register_start reports for an address key (0 when registration is open). */
export async function registerStart(client: pg.ClientBase, ip: Buffer | null): Promise<number> {
  const r = await client.query<{ retry_after_seconds: number }>(
    'select * from auth_register_start($1)',
    [ip],
  )
  if (r.rows.length !== 1) throw new Error('auth_register_start returned no single row')
  return r.rows[0]?.retry_after_seconds ?? -1
}

export interface LoginArgs {
  readonly email: string | null
  readonly segment: string | null
  readonly ip: Buffer
  readonly token?: Buffer
  readonly presented?: Buffer | null
  readonly rehash?: string | null
}

export async function loginFinish(client: pg.ClientBase, a: LoginArgs): Promise<Outcome> {
  const r = await client.query<Outcome>('select * from auth_login_finish($1, $2, $3, $4, $5, $6)', [
    a.email,
    a.segment,
    a.ip,
    a.token ?? key32(),
    a.presented ?? null,
    a.rehash ?? null,
  ])
  const result = r.rows[0]
  if (result === undefined) throw new Error('auth_login_finish returned no row')
  return result
}

export interface StartResult {
  readonly phc_prefix: string | null
  readonly retry_after_seconds: number
}

export async function loginStart(
  client: pg.ClientBase,
  address: string | null,
  ip: Buffer,
): Promise<StartResult> {
  const r = await client.query<StartResult>('select * from auth_login_start($1, $2)', [address, ip])
  const result = r.rows[0]
  if (result === undefined) throw new Error('auth_login_start returned no row')
  return result
}

export interface SessionRow {
  readonly user_id: string
  readonly email: string
  readonly display_name: string
  readonly locale: string
  readonly expires_at: Date
}

export async function sessionUser(
  client: pg.ClientBase,
  token: Buffer,
): Promise<readonly SessionRow[]> {
  return (await client.query<SessionRow>('select * from auth_session_user($1)', [token])).rows
}

/** The stored counter row, read as the owner, or undefined. */
export async function counter(
  owner: pg.ClientBase,
  c: CounterKey,
): Promise<{ attempts: number; window_started_at: Date } | undefined> {
  const r = await owner.query<{ attempts: number; window_started_at: Date }>(
    'select attempts, window_started_at from auth_throttle where key_hash = $1',
    [await storedKey(owner, c)],
  )
  return r.rows[0]
}

/** Sets a counter directly as the owner (window start given as an interval before now). */
export async function setCounter(
  owner: pg.ClientBase,
  c: CounterKey,
  attempts: number,
  startedAgo = '0 seconds',
): Promise<void> {
  await owner.query(
    `insert into auth_throttle (key_hash, window_started_at, attempts)
     values ($1, now() - $3::interval, $2)
     on conflict (key_hash) do update
       set attempts = excluded.attempts, window_started_at = excluded.window_started_at`,
    [await storedKey(owner, c), attempts, startedAgo],
  )
}

/** Error code of a statement that is expected to fail, or 'ok'. */
export async function codeOf(
  client: pg.ClientBase,
  sql: string,
  values: readonly unknown[],
): Promise<string> {
  try {
    await client.query(sql, [...values])
    return 'ok'
  } catch (error) {
    return (error as { code?: string }).code ?? 'unknown'
  }
}
