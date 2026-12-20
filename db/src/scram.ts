// SCRAM-SHA-256 password verifier, computed on the client so the plaintext password never travels
// in SQL text (where a failing statement could write it to the server log, and where
// pg_stat_activity shows it). PostgreSQL stores a password literal of this exact shape as given.
// Shape: SCRAM-SHA-256$<iterations>:<salt b64>$<StoredKey b64>:<ServerKey b64> (RFC 5802, 7677).
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto'

/** PostgreSQL's default scram_iterations. */
export const SCRAM_ITERATIONS = 4096
const SALT_BYTES = 16
const KEY_BYTES = 32

/**
 * Minimal SASLprep, the same steps the pg client applies before it logs in, so a verifier made
 * here matches what the client proves: non-ASCII spaces become U+0020, characters "commonly
 * mapped to nothing" are dropped, and the result is NFKC-normalised. Not done (as in the pg
 * client): RFC 4013's prohibited-character and bidirectional checks. ASCII passwords are
 * unchanged.
 */
export function saslPrep(password: string): string {
  const nonAsciiSpace = /[\u00A0\u1680\u2000-\u200B\u202F\u205F\u3000]/g
  // Includes zero-width joiners and variation selectors on purpose (RFC 3454 table B.1).
  // eslint-disable-next-line no-misleading-character-class
  const mappedToNothing = /[\u00AD\u034F\u1806\u180B-\u180D\u200C\u200D\u2060\uFE00-\uFE0F\uFEFF]/g
  return password.replace(nonAsciiSpace, ' ').replace(mappedToNothing, '').normalize('NFKC')
}

const hmac = (key: Buffer, text: string): Buffer => createHmac('sha256', key).update(text).digest()

export function scramSha256Verifier(
  password: string,
  salt: Buffer = randomBytes(SALT_BYTES),
  iterations: number = SCRAM_ITERATIONS,
): string {
  const salted = pbkdf2Sync(
    Buffer.from(saslPrep(password), 'utf8'),
    salt,
    iterations,
    KEY_BYTES,
    'sha256',
  )
  const storedKey = createHash('sha256').update(hmac(salted, 'Client Key')).digest()
  const serverKey = hmac(salted, 'Server Key')
  return (
    `SCRAM-SHA-256$${String(iterations)}:${salt.toString('base64')}` +
    `$${storedKey.toString('base64')}:${serverKey.toString('base64')}`
  )
}
