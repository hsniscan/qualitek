import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { argon2idHasher } from './auth/password.ts'
import { HTTP_ORIGIN_WARNING, prepareStartup } from './startup.ts'
import { packageFolder, samplePackage } from './test-support/package-folder.ts'

const MAIN = fileURLToPath(new URL('./main.ts', import.meta.url))

const ENV = {
  APP_DB_HOST: '127.0.0.1',
  APP_DB_PORT: '1',
  APP_DB_NAME: 'none',
  APP_DB_USER: 'none',
  APP_DB_PASSWORD: 'not-a-secret',
  APP_ORIGIN: 'http://127.0.0.1:4700',
  APP_SECRET: 'startup-test-secret-0123456789-0123456789',
}

/** Runs main.ts with only the given environment (no .env) and returns its exit and stderr. */
function runMain(
  env: Record<string, string>,
  nodeArgs: readonly string[] = [],
): { status: number | null; stderr: string } {
  const result = spawnSync(process.execPath, [...nodeArgs, MAIN], {
    env: { PATH: process.env['PATH'] ?? '', SystemRoot: process.env['SystemRoot'] ?? '', ...env },
    encoding: 'utf8',
    timeout: 20_000,
  })
  return { status: result.status, stderr: result.stderr }
}

describe('prepareStartup', () => {
  it('passes the argon2id self-test and warns about an http origin only', async () => {
    expect(await prepareStartup({ APP_ORIGIN: 'http://127.0.0.1:4700' }, argon2idHasher)).toEqual({
      ok: true,
      warnings: [HTTP_ORIGIN_WARNING],
    })
    expect(
      await prepareStartup({ APP_ORIGIN: 'https://kalite.example.test' }, argon2idHasher),
    ).toEqual({
      ok: true,
      warnings: [],
    })
  })

  it('fails when hashing fails', async () => {
    const result = await prepareStartup({ APP_ORIGIN: 'http://x.test' }, () =>
      Promise.reject(new Error('no')),
    )
    expect(result.ok).toBe(false)
  })
})

// Each test starts the real program once or twice, about a second each on an idle machine. What it
// prints is under test, not how long it takes, so a busy machine gets time.
describe('main.ts at startup', { timeout: 30_000 }, () => {
  it('exits 1 naming APP_ORIGIN and APP_SECRET, never their values, when they are missing or bad', () => {
    const missing = runMain({ ...ENV, APP_ORIGIN: '', APP_SECRET: '' })
    const bad = runMain({
      ...ENV,
      APP_ORIGIN: 'http://origin-marker.test/path',
      APP_SECRET: 'short-marker',
    })

    for (const { status, stderr } of [missing, bad]) {
      expect(status).toBe(1)
      expect(stderr).toContain('APP_ORIGIN')
      expect(stderr).toContain('APP_SECRET')
      expect(stderr).not.toContain('marker')
    }
  })

  it('exits 1 naming the package and its version when it does not match the lock file', () => {
    const folder = packageFolder()
    try {
      folder.write('sample', samplePackage('sample'))
      folder.lock()
      folder.write('sample', samplePackage('sample', { label: { tr: 'y', en: 'y' } }))
      const { status, stderr } = runMain({ ...ENV, PACKAGES_DIR: folder.dir })
      expect(status).toBe(1)
      expect(stderr).toContain('sample@1.0.0')
      expect(stderr).toContain('lock file')
    } finally {
      folder.remove()
    }
  })

  it('exits 1 when a package does not compose or validate', () => {
    const folder = packageFolder()
    try {
      folder.write('sample', samplePackage('sample', { requires: { gone: '1' } }))
      folder.lock()
      const { status, stderr } = runMain({ ...ENV, PACKAGES_DIR: folder.dir })
      expect(status).toBe(1)
      expect(stderr).toContain('requirement_missing')
    } finally {
      folder.remove()
    }
  })

  it('exits 1 with a bilingual message when node:crypto has no argon2', () => {
    // Removes argon2 from node:crypto before main.ts loads, as on a Node without it.
    const preload =
      "data:text/javascript,import c from 'node:crypto';import {syncBuiltinESMExports} from 'node:module';" +
      'c.argon2=undefined;syncBuiltinESMExports();'
    const { status, stderr } = runMain(ENV, ['--import', preload])

    expect(status).toBe(1)
    expect(stderr).toMatch(/Parola özeti \(argon2id\).*\/ Password hashing \(argon2id\)/)
  })
})
