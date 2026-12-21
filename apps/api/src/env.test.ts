import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnv as parseDotenv } from 'node:util'
import { describe, expect, it } from 'vitest'
import { APP_SECRET_PLACEHOLDER, parseEnv } from './env.ts'

const validSource: Record<string, string> = {
  APP_DB_HOST: '127.0.0.1',
  APP_DB_PORT: '54320',
  APP_DB_USER: 'test_user',
  APP_DB_PASSWORD: 'test-password',
  APP_DB_NAME: 'test_db',
  APP_ORIGIN: 'http://127.0.0.1:4700',
  APP_SECRET: 'test-secret-0123456789-0123456789-abcdef',
}

describe('PACKAGES_DIR', () => {
  it('is optional and must be an absolute path when it is set', () => {
    const dir = fileURLToPath(new URL('.', import.meta.url))
    const given = parseEnv({ ...validSource, PACKAGES_DIR: dir })
    expect(given.ok && given.env.PACKAGES_DIR).toBe(dir)
    for (const PACKAGES_DIR of ['packages', '../packages', '']) {
      const result = parseEnv({ ...validSource, PACKAGES_DIR })
      expect(result).toMatchObject({
        ok: false,
        message: expect.stringContaining('PACKAGES_DIR') as string,
      })
    }
  })
})

describe('parseEnv', () => {
  it('accepts a complete environment and applies defaults', () => {
    const result = parseEnv(validSource)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.env).toEqual({
      API_HOST: '127.0.0.1',
      API_PORT: 4710,
      LOG_LEVEL: 'info',
      APP_DB_HOST: '127.0.0.1',
      APP_DB_PORT: 54320,
      APP_DB_USER: 'test_user',
      APP_DB_PASSWORD: 'test-password',
      APP_DB_NAME: 'test_db',
      APP_ORIGIN: 'http://127.0.0.1:4700',
      APP_SECRET: 'test-secret-0123456789-0123456789-abcdef',
      TRUST_PROXY: false,
      HASH_CONCURRENCY: 2,
      REGISTRATION_ENABLED: true,
      API_MAX_CONNECTIONS: 1000,
    })
  })

  it('reads overridden ports and log level', () => {
    const result = parseEnv({ ...validSource, API_PORT: '5000', LOG_LEVEL: 'debug' })

    expect(result.ok && result.env.API_PORT).toBe(5000)
    expect(result.ok && result.env.LOG_LEVEL).toBe('debug')
  })

  it('fails with a message naming every missing database variable', () => {
    const result = parseEnv({})

    expect(result.ok).toBe(false)
    if (result.ok) return
    for (const name of [
      'APP_DB_HOST',
      'APP_DB_PORT',
      'APP_DB_USER',
      'APP_DB_PASSWORD',
      'APP_DB_NAME',
      'APP_ORIGIN',
      'APP_SECRET',
    ]) {
      expect(result.message).toContain(name)
    }
  })

  it.each([
    ['API_PORT', 'abc'],
    ['API_PORT', '70000'],
    ['APP_DB_PORT', '0'],
    ['LOG_LEVEL', 'verbose'],
    ['APP_DB_PASSWORD', ''],
    ['APP_ORIGIN', 'not a url'],
    ['APP_ORIGIN', 'ftp://127.0.0.1'],
    ['APP_ORIGIN', 'http://127.0.0.1:4700/app'],
    ['APP_ORIGIN', 'http://127.0.0.1:4700/'],
    ['APP_ORIGIN', 'http://127.0.0.1:4700?x=1'],
    ['APP_ORIGIN', 'http://user@127.0.0.1:4700'],
    ['APP_SECRET', 'too-short-secret'],
    ['TRUST_PROXY', 'yes'],
    ['HASH_CONCURRENCY', '0'],
    ['HASH_CONCURRENCY', '17'],
    ['HASH_CONCURRENCY', '1.5'],
    ['REGISTRATION_ENABLED', 'off'],
    ['API_MAX_CONNECTIONS', '0'],
    ['API_MAX_CONNECTIONS', '1.5'],
    ['API_MAX_CONNECTIONS', '100001'],
  ])('rejects invalid %s=%j', (name, value) => {
    const result = parseEnv({ ...validSource, [name]: value })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.message).toContain(name)
  })

  it('never echoes the database password in the error message', () => {
    const result = parseEnv({ ...validSource, APP_DB_PORT: 'x' })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.message).not.toContain('test-password')
  })
})

describe('parseEnv: the new settings of decision 0010', () => {
  it.each([
    ['true', true],
    ['false', false],
    ['1', true],
    ['0', false],
  ])('reads TRUST_PROXY and REGISTRATION_ENABLED=%j', (raw, expected) => {
    const result = parseEnv({ ...validSource, TRUST_PROXY: raw, REGISTRATION_ENABLED: raw })

    expect(result.ok && result.env.TRUST_PROXY).toBe(expected)
    expect(result.ok && result.env.REGISTRATION_ENABLED).toBe(expected)
  })

  it('accepts an https origin and reads HASH_CONCURRENCY', () => {
    const result = parseEnv({
      ...validSource,
      APP_ORIGIN: 'https://kalite.example.test',
      HASH_CONCURRENCY: '16',
    })

    expect(result.ok && result.env.APP_ORIGIN).toBe('https://kalite.example.test')
    expect(result.ok && result.env.HASH_CONCURRENCY).toBe(16)
  })

  it('never echoes APP_SECRET or APP_ORIGIN in the error message', () => {
    const shortSecret = 'short-secret-marker'
    const badOrigin = 'http://origin-marker.test/path'
    const result = parseEnv({ ...validSource, APP_SECRET: shortSecret, APP_ORIGIN: badOrigin })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.message).toContain('APP_SECRET')
    expect(result.message).toContain('APP_ORIGIN')
    expect(result.message).not.toContain('marker')
  })
})

describe('APP_SECRET placeholder (L7)', () => {
  it('rejects the .env.example placeholder, naming the variable and the env script, never the value', () => {
    const result = parseEnv({ ...validSource, APP_SECRET: APP_SECRET_PLACEHOLDER })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.message).toContain('APP_SECRET')
    expect(result.message).toContain('pnpm env:init')
    expect(result.message).not.toContain(APP_SECRET_PLACEHOLDER)
  })

  it('accepts a value that merely contains the placeholder (exact match only)', () => {
    expect(parseEnv({ ...validSource, APP_SECRET: `${APP_SECRET_PLACEHOLDER}-x` }).ok).toBe(true)
  })
})

describe('.env.example', () => {
  // .env.example is never used as it is: pnpm env:init (and pnpm dev, db:up, db:migrate) copy it
  // to .env with a generated APP_SECRET. So the example must parse except for that one deliberate
  // rejection, and parse completely once the secret is replaced as the script replaces it.
  const examplePath = fileURLToPath(new URL('../../../.env.example', import.meta.url))
  const example = parseDotenv(readFileSync(examplePath, 'utf8'))

  it('holds exactly the placeholder the parser rejects, and nothing else is rejected', () => {
    expect(example['APP_SECRET']).toBe(APP_SECRET_PLACEHOLDER)
    const result = parseEnv(example)

    expect(result.ok).toBe(false)
    if (result.ok) return
    const problems = result.message.split('\n').filter((line) => line.startsWith('  - '))
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatch(/^ {2}- APP_SECRET: /)
  })

  it('satisfies the env schema once APP_SECRET is generated, so a copied .env starts the API', () => {
    const result = parseEnv({ ...example, APP_SECRET: 'generated-0123456789-0123456789-abcdef' })

    expect(result.ok).toBe(true)
  })
})
