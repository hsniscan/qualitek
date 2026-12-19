import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnv as parseDotenv } from 'node:util'
import { describe, expect, it } from 'vitest'
import { parseEnv } from './env.ts'

const validSource: Record<string, string> = {
  APP_DB_HOST: '127.0.0.1',
  APP_DB_PORT: '54320',
  APP_DB_USER: 'test_user',
  APP_DB_PASSWORD: 'test-password',
  APP_DB_NAME: 'test_db',
}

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

describe('.env.example', () => {
  it('satisfies the env schema, so a copied .env starts the API', () => {
    const examplePath = fileURLToPath(new URL('../../../.env.example', import.meta.url))
    const result = parseEnv(parseDotenv(readFileSync(examplePath, 'utf8')))

    expect(result.ok).toBe(true)
  })
})
