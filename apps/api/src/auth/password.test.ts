import { argon2 } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import {
  CURRENT_PARAMS,
  DUMMY_PREFIX,
  ServiceBusyError,
  argon2idHasher,
  createPasswords,
  encodePhc,
  parsePhc,
  parsePhcPrefix,
  phcPrefix,
  sameParams,
  selfTest,
  type Argon2Hasher,
} from './password.ts'
import { PHC_SAMPLES } from '../test-support/phc-samples.ts'

const SALT = Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex')
const b64 = (bytes: Buffer): string => bytes.toString('base64').replace(/=+$/, '')
const HASH43 = b64(Buffer.alloc(32, 7))

/** A fast, deterministic stand-in for argon2id; records every call. */
function fakeHasher(): Argon2Hasher & { calls: { password: string; salt: Buffer }[] } {
  const calls: { password: string; salt: Buffer }[] = []
  const hasher = (password: string, salt: Buffer): Promise<Buffer> => {
    calls.push({ password, salt })
    return Promise.resolve(Buffer.alloc(32, salt[0] ?? 0))
  }
  return Object.assign(hasher, { calls })
}

describe('argon2id through node:crypto', () => {
  it('reproduces the RFC 9106 argon2id test vector (section 5.3), so the call is the real one', async () => {
    const tag = await new Promise<Buffer>((resolve, reject) => {
      argon2(
        'argon2id',
        {
          message: Buffer.alloc(32, 1),
          nonce: Buffer.alloc(16, 2),
          secret: Buffer.alloc(8, 3),
          associatedData: Buffer.alloc(12, 4),
          parallelism: 4,
          tagLength: 32,
          memory: 32,
          passes: 3,
        },
        (error, key) => {
          if (error) reject(error)
          else resolve(key)
        },
      )
    })
    expect(tag.toString('hex')).toBe(
      '0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659',
    )
  })

  it('matches fixed vectors for the current and the weakest accepted parameters', async () => {
    const password = 'doğru-at-pil-zımba'
    expect(b64(await argon2idHasher(password, SALT, CURRENT_PARAMS))).toBe(
      'wee6av/rgfSzKG4REnlTL8uWnZiArZKWmgL/dqYckxc',
    )
    expect(
      b64(await argon2idHasher(password, SALT, { memory: 8192, passes: 1, parallelism: 1 })),
    ).toBe('YDnsOZPDXgaMasKCRHq3y3LPMiHzRd06id2L3lzCcs4')
  })
})

describe('PHC strings', () => {
  it('encodes the current parameters in the stored form and parses it back', () => {
    const phc = encodePhc(CURRENT_PARAMS, SALT, Buffer.alloc(32, 7))

    expect(phc).toBe(`$argon2id$v=19$m=65536,t=3,p=4$AAECAwQFBgcICQoLDA0ODw$${HASH43}`)
    expect(parsePhc(phc)).toEqual({ params: CURRENT_PARAMS, salt: SALT, segment: HASH43 })
    expect(phcPrefix(CURRENT_PARAMS, SALT)).toBe(
      '$argon2id$v=19$m=65536,t=3,p=4$AAECAwQFBgcICQoLDA0ODw$',
    )
    expect(parsePhcPrefix(phcPrefix(CURRENT_PARAMS, SALT))).toEqual({
      params: CURRENT_PARAMS,
      salt: SALT,
    })
  })

  const salt22 = 'AAECAwQFBgcICQoLDA0ODw'
  const valid = (params: string, salt = salt22, hash = HASH43): string =>
    `$argon2id$v=19$${params}$${salt}$${hash}`

  // Shared with the database test (auth-phc.db.test.ts), which runs the same samples through
  // auth_phc_ok.
  it.each(PHC_SAMPLES)('%s → %s', (sample, accepted) => {
    expect(parsePhc(sample) !== null).toBe(accepted)
  })

  it('accepts the bounds and rejects one past them', () => {
    expect(parsePhc(valid('m=8192,t=1,p=1'))).not.toBeNull()
    expect(parsePhc(valid('m=262144,t=10,p=8'))).not.toBeNull()
    expect(parsePhc(valid('m=8191,t=1,p=1'))).toBeNull()
    expect(parsePhc(valid('m=262145,t=1,p=1'))).toBeNull()
    expect(parsePhc(valid('m=65536,t=11,p=4'))).toBeNull()
    expect(parsePhc(valid('m=65536,t=3,p=9'))).toBeNull()
  })

  it('rejects a prefix that carries the hash or lacks the closing $', () => {
    expect(parsePhcPrefix(valid('m=65536,t=3,p=4'))).toBeNull()
    expect(parsePhcPrefix(`$argon2id$v=19$m=65536,t=3,p=4$${salt22}`)).toBeNull()
  })

  it('keeps a dummy prefix with the current parameters', () => {
    expect(parsePhcPrefix(DUMMY_PREFIX)?.params).toEqual(CURRENT_PARAMS)
    expect(sameParams(CURRENT_PARAMS, { memory: 65536, passes: 3, parallelism: 4 })).toBe(true)
    expect(sameParams(CURRENT_PARAMS, { memory: 65536, passes: 2, parallelism: 4 })).toBe(false)
  })
})

describe('createPasswords', () => {
  it('hashes a new password with a fresh 16-byte salt and the current parameters', async () => {
    const hasher = fakeHasher()
    const passwords = createPasswords({ hasher, concurrency: 1 })

    const a = parsePhc(await passwords.hashNew('parola-parola'))
    const b = parsePhc(await passwords.hashNew('parola-parola'))

    expect(a?.params).toEqual(CURRENT_PARAMS)
    expect(a?.salt).toHaveLength(16)
    expect(a?.salt.equals(b?.salt ?? Buffer.alloc(0))).toBe(false)
  })

  it('normalises to NFC and changes nothing else (no trimming)', async () => {
    const hasher = fakeHasher()
    const passwords = createPasswords({ hasher, concurrency: 1 })

    await passwords.hashNew(' s\u0327ifre ')

    expect(hasher.calls[0]?.password).toBe(' şifre ')
  })

  it('uses the stored salt, and the dummy prefix when the address is unknown', async () => {
    const hasher = fakeHasher()
    const passwords = createPasswords({ hasher, concurrency: 1 })

    const known = await passwords.loginMaterial('x', phcPrefix(CURRENT_PARAMS, SALT))
    const unknown = await passwords.loginMaterial('x', null)

    expect(hasher.calls.map((call) => b64(call.salt))).toEqual([
      b64(SALT),
      b64(parsePhcPrefix(DUMMY_PREFIX)?.salt ?? Buffer.alloc(0)),
    ])
    expect(known).toEqual({ segment: b64(Buffer.alloc(32, 0)), rehash: null, usedDummy: false })
    expect(unknown.usedDummy).toBe(true)
    expect(unknown.segment).toMatch(/^[A-Za-z0-9+/]{43}$/)
  })

  it('treats a malformed stored prefix like an unknown address', async () => {
    const hasher = fakeHasher()
    const passwords = createPasswords({ hasher, concurrency: 1 })

    expect((await passwords.loginMaterial('x', '$argon2i$v=19$m=1,t=1,p=1$AA$')).usedDummy).toBe(
      true,
    )
  })

  it('computes a fresh PHC with the current parameters when the stored ones are weaker', async () => {
    const hasher = fakeHasher()
    const passwords = createPasswords({ hasher, concurrency: 1 })
    const weak = { memory: 8192, passes: 1, parallelism: 1 }

    const material = await passwords.loginMaterial('x', phcPrefix(weak, SALT))

    expect(hasher.calls).toHaveLength(2)
    expect(parsePhc(material.rehash ?? '')?.params).toEqual(CURRENT_PARAMS)
  })

  it('answers busy once the running and waiting slots are full', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const slow: Argon2Hasher = async () => {
      await gate
      return Buffer.alloc(32)
    }
    const passwords = createPasswords({ hasher: slow, concurrency: 1, queueLimit: 2 })

    const admitted = [1, 2, 3].map(() => passwords.hashNew('parola-parola'))
    await expect(passwords.hashNew('parola-parola')).rejects.toBeInstanceOf(ServiceBusyError)
    release()
    await expect(Promise.all(admitted)).resolves.toHaveLength(3)
  })
})

describe('selfTest', () => {
  it('passes with the real hasher', async () => {
    await expect(selfTest(argon2idHasher)).resolves.toBeUndefined()
  })

  it('fails with a bilingual message when hashing is unavailable', async () => {
    const broken = vi.fn<Argon2Hasher>().mockRejectedValue(new TypeError('argon2 missing'))

    await expect(selfTest(broken)).rejects.toThrow(/argon2id.*\/.*argon2id/s)
  })

  it('fails when the hasher returns a wrong-sized tag', async () => {
    await expect(selfTest(() => Promise.resolve(Buffer.alloc(8)))).rejects.toThrow()
  })
})
