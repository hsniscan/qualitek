import { randomBytes } from 'node:crypto'
import { Secret } from './secret.ts'

/**
 * Someone made up for one test. The address is new each time, so tests never meet each other, and
 * ends in .test, which belongs to nobody (RFC 2606): no message can ever reach a stranger.
 */
export interface Person {
  readonly name: string
  readonly email: string
  readonly password: Secret
}

export function person(name: string): Person {
  return {
    name,
    email: `kisi-${randomBytes(6).toString('hex')}@ornek.test`,
    password: new Secret(randomBytes(18).toString('base64url')),
  }
}
