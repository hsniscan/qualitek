// Password hashing (decision 0010 §2): argon2id from node:crypto, PHC strings, the login material
// sent to the database, and the bound on concurrent hashes.
import { argon2, randomBytes } from 'node:crypto'
import { createSemaphore, SemaphoreFullError } from './semaphore.ts'

export interface Argon2Params {
  /** Memory in KiB (m). */
  readonly memory: number
  /** Passes (t). */
  readonly passes: number
  /** Lanes (p). */
  readonly parallelism: number
}

export const CURRENT_PARAMS: Argon2Params = { memory: 65536, passes: 3, parallelism: 4 }
export const SALT_BYTES = 16
export const TAG_BYTES = 32
/** Waiting hashes beyond the running ones; one more gets 503 service_busy. */
export const HASH_QUEUE_LIMIT = 32

/** The bounds auth_phc_ok enforces (0007_auth.sql); anything outside counts as "no password". */
const BOUNDS = {
  memory: [8192, 262144],
  passes: [1, 10],
  parallelism: [1, 8],
} as const

// The same pattern as auth_phc_ok: argon2id, v=19, unpadded standard base64 salt of 22..86
// characters and a 43-character hash.
const HEAD = String.raw`^\$argon2id\$v=19\$m=(\d{1,7}),t=(\d{1,2}),p=(\d{1,2})\$([A-Za-z0-9+/]{22,86})\$`
const PHC_PATTERN = new RegExp(`${HEAD}([A-Za-z0-9+/]{43})$`)
const PREFIX_PATTERN = new RegExp(`${HEAD}$`)

/** Unpadded standard base64. */
const b64 = (bytes: Buffer): string => bytes.toString('base64').replace(/=+$/, '')

export interface ParsedPrefix {
  readonly params: Argon2Params
  readonly salt: Buffer
}

export interface ParsedPhc extends ParsedPrefix {
  /** The 43-character hash part. */
  readonly segment: string
}

function paramsFrom(match: RegExpExecArray): Argon2Params | null {
  const params = {
    memory: Number(match[1]),
    passes: Number(match[2]),
    parallelism: Number(match[3]),
  }
  const inside = (Object.keys(BOUNDS) as (keyof Argon2Params)[]).every(
    (name) => params[name] >= BOUNDS[name][0] && params[name] <= BOUNDS[name][1],
  )
  return inside ? params : null
}

function parseWith(pattern: RegExp, value: string): (ParsedPrefix & { tail?: string }) | null {
  const match = pattern.exec(value)
  if (match === null) return null
  const params = paramsFrom(match)
  if (params === null) return null
  const salt = Buffer.from(match[4] ?? '', 'base64')
  return match[5] === undefined ? { params, salt } : { params, salt, tail: match[5] }
}

/** Strict parse of a stored PHC string; null for anything the database would not accept. */
export function parsePhc(value: string): ParsedPhc | null {
  const parsed = parseWith(PHC_PATTERN, value)
  if (parsed?.tail === undefined) return null
  return { params: parsed.params, salt: parsed.salt, segment: parsed.tail }
}

/** Strict parse of what auth_login_start returns: the PHC string up to and including its last '$'. */
export function parsePhcPrefix(value: string): ParsedPrefix | null {
  const parsed = parseWith(PREFIX_PATTERN, value)
  return parsed === null ? null : { params: parsed.params, salt: parsed.salt }
}

export const phcPrefix = (params: Argon2Params, salt: Buffer): string =>
  `$argon2id$v=19$m=${String(params.memory)},t=${String(params.passes)},p=${String(params.parallelism)}$${b64(salt)}$`

export const encodePhc = (params: Argon2Params, salt: Buffer, hash: Buffer): string =>
  phcPrefix(params, salt) + b64(hash)

export const sameParams = (a: Argon2Params, b: Argon2Params): boolean =>
  a.memory === b.memory && a.passes === b.passes && a.parallelism === b.parallelism

/**
 * Hashed for an unknown address so it costs the same as a known one (decision 0010 §6): the
 * current parameters and a constant salt.
 */
const DUMMY: ParsedPrefix = {
  params: CURRENT_PARAMS,
  salt: Buffer.from('qualitek-dummy-1', 'utf8'),
}
export const DUMMY_PREFIX = phcPrefix(DUMMY.params, DUMMY.salt)

/** Computes an argon2id tag of TAG_BYTES bytes. The password is already NFC-normalised. */
export type Argon2Hasher = (password: string, salt: Buffer, params: Argon2Params) => Promise<Buffer>

/** The real hasher: node:crypto's asynchronous argon2 (runs on the libuv thread pool). */
export const argon2idHasher: Argon2Hasher = (password, salt, params) =>
  new Promise((resolve, reject) => {
    argon2(
      'argon2id',
      {
        message: password,
        nonce: salt,
        parallelism: params.parallelism,
        tagLength: TAG_BYTES,
        memory: params.memory,
        passes: params.passes,
      },
      (error, key) => {
        if (error) reject(error)
        else resolve(key)
      },
    )
  })

/** Too many hashes running and waiting: the request gets 503 service_busy. */
export class ServiceBusyError extends Error {
  override readonly name = 'ServiceBusyError'
}

export interface LoginMaterial {
  /** The 43-character hash segment sent to auth_login_finish. */
  readonly segment: string
  /** A fresh PHC with the current parameters when the stored ones differ, else null. */
  readonly rehash: string | null
  /** True when the dummy prefix stood in for a missing or malformed stored one. */
  readonly usedDummy: boolean
}

export interface Passwords {
  /** A PHC string for a new password: fresh salt, current parameters. */
  readonly hashNew: (password: string) => Promise<string>
  /** Hashes the attempt with the stored salt and parameters (or the dummy ones). */
  readonly loginMaterial: (password: string, storedPrefix: string | null) => Promise<LoginMaterial>
}

export interface PasswordOptions {
  readonly hasher: Argon2Hasher
  readonly concurrency: number
  readonly queueLimit?: number
}

export function createPasswords({
  hasher,
  concurrency,
  queueLimit = HASH_QUEUE_LIMIT,
}: PasswordOptions): Passwords {
  const semaphore = createSemaphore({ concurrency, queueLimit })

  const limited = async <T>(task: () => Promise<T>): Promise<T> => {
    try {
      return await semaphore.run(task)
    } catch (error) {
      if (error instanceof SemaphoreFullError) throw new ServiceBusyError('hash queue full')
      throw error
    }
  }

  const fresh = async (normalised: string): Promise<string> => {
    const salt = randomBytes(SALT_BYTES)
    return encodePhc(CURRENT_PARAMS, salt, await hasher(normalised, salt, CURRENT_PARAMS))
  }

  return {
    hashNew: (password) => limited(() => fresh(password.normalize('NFC'))),
    loginMaterial: (password, storedPrefix) =>
      limited(async () => {
        const normalised = password.normalize('NFC')
        const stored = storedPrefix === null ? null : parsePhcPrefix(storedPrefix)
        const { params, salt } = stored ?? DUMMY
        const segment = b64(await hasher(normalised, salt, params))
        const rehash =
          stored !== null && !sameParams(params, CURRENT_PARAMS) ? await fresh(normalised) : null
        return { segment, rehash, usedDummy: stored === null }
      }),
  }
}

/**
 * One hash at boot (decision 0010 §2). Rejects with a bilingual message when this Node has no
 * usable argon2id; the caller exits.
 */
export async function selfTest(hasher: Argon2Hasher): Promise<void> {
  let tag: Buffer
  try {
    tag = await hasher('qualitek-self-test', Buffer.alloc(SALT_BYTES, 1), CURRENT_PARAMS)
  } catch {
    throw new Error(unavailableMessage)
  }
  if (tag.length !== TAG_BYTES) throw new Error(unavailableMessage)
}

const unavailableMessage =
  'Parola özeti (argon2id) bu Node sürümünde çalışmıyor; Node 24.7 ya da üstü gerekir. / ' +
  'Password hashing (argon2id) is not available in this Node version; Node 24.7 or later is required.'
