// The invitation link and its key (decision 0013 §5). The link carries 32 random bytes; the
// database is given only h1 = sha256(those bytes) and keeps sha256(h1). Whoever can read the table
// cannot find h1, and an h1 that ends up in a database log does not open the page. None of the
// three is ever logged.
import { createHash, randomBytes } from 'node:crypto'

const KEY_BYTES = 32
const KEY = /^[A-Za-z0-9_-]{43}$/

const sha256 = (bytes: Buffer): Buffer => createHash('sha256').update(bytes).digest()

export interface NewInviteKey {
  /** What follows # in the link: base64url, 43 characters. */
  readonly value: string
  /** sha256(h1): what the table keeps, for app_invitation_create. */
  readonly tokenHash: Buffer
}

export function newInviteKey(): NewInviteKey {
  const raw = randomBytes(KEY_BYTES)
  return { value: raw.toString('base64url'), tokenHash: sha256(sha256(raw)) }
}

/**
 * h1 of a presented key, for the preview and the acceptance; null when it is not a key in its one
 * canonical spelling, and then the database is not asked (as with session tokens, session-token.ts).
 */
export function inviteKeyHash(value: unknown): Buffer | null {
  if (typeof value !== 'string' || !KEY.test(value)) return null
  const raw = Buffer.from(value, 'base64url')
  return raw.toString('base64url') === value ? sha256(raw) : null
}

/** What follows # is sent to no server of ours, nor in a Referer header. */
export const inviteLink = (appOrigin: string, key: NewInviteKey): string =>
  `${appOrigin}/invite#${key.value}`
