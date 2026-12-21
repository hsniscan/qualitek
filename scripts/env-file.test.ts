import { parseEnv } from 'node:util'
import { describe, expect, it } from 'vitest'
import { appendMissingKeys, envFromExample, newSecret } from './env-file.ts'

const EXAMPLE = [
  '# Yorum',
  'POSTGRES_USER=qualitek',
  '',
  '# Gizli anahtar',
  'APP_SECRET=placeholder-placeholder-placeholder-123',
  'APP_ORIGIN=http://127.0.0.1:4700',
  '',
].join('\n')

const SECRET = 'generated-secret-value'

describe('envFromExample', () => {
  it('copies the example but writes a generated APP_SECRET instead of the placeholder', () => {
    const text = envFromExample(EXAMPLE, SECRET)

    expect(parseEnv(text)).toEqual({
      POSTGRES_USER: 'qualitek',
      APP_SECRET: SECRET,
      APP_ORIGIN: 'http://127.0.0.1:4700',
    })
    expect(text).toContain('# Gizli anahtar')
  })
})

describe('appendMissingKeys', () => {
  it('appends only the missing keys and never changes existing lines', () => {
    const existing = 'POSTGRES_USER=custom\r\nEXTRA=1'
    const { text, added } = appendMissingKeys(existing, EXAMPLE, SECRET)

    expect(added).toEqual(['APP_SECRET', 'APP_ORIGIN'])
    expect(text.startsWith(existing)).toBe(true)
    expect(parseEnv(text)).toEqual({
      POSTGRES_USER: 'custom',
      EXTRA: '1',
      APP_SECRET: SECRET,
      APP_ORIGIN: 'http://127.0.0.1:4700',
    })
  })

  it('keeps an existing APP_SECRET and adds nothing when every key is present', () => {
    const existing = 'POSTGRES_USER=a\nAPP_SECRET=mine\nAPP_ORIGIN=https://x.test\n'
    const result = appendMissingKeys(existing, EXAMPLE, SECRET)

    expect(result).toEqual({ text: existing, added: [] })
  })

  it('counts a key that is present but empty as present', () => {
    const existing = 'POSTGRES_USER=\nAPP_SECRET=\nAPP_ORIGIN=\n'

    expect(appendMissingKeys(existing, EXAMPLE, SECRET).added).toEqual([])
  })
})

describe('newSecret', () => {
  it('is 48 random bytes in base64url, different every time', () => {
    const a = newSecret()

    expect(a).toMatch(/^[A-Za-z0-9_-]{64}$/)
    expect(newSecret()).not.toBe(a)
  })
})
