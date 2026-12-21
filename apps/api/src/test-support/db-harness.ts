// The real API on a scratch database (@qualitek/db/testing): created and migrated per test file,
// connected as the application role, dropped afterwards. The developer's database is untouched.
import { randomBytes } from 'node:crypto'
import { createScratchDatabase, type ScratchDatabase } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import pg from 'pg'
import { createApp } from '../app.ts'
import { createPgAuthStore, type AuthStore } from '../auth/auth-store.ts'
import { argon2idHasher, createPasswords } from '../auth/password.ts'
import type { AuthDeps } from '../auth/routes.ts'
import type { Logger } from '../logger.ts'
import { TEST_ORIGIN, TEST_SECRET, silentLogger, spyHasher, type SpyHasher } from './fakes.ts'

export interface DbHarness {
  readonly db: ScratchDatabase
  /** The application role's pool, as main.ts builds it. */
  readonly pool: pg.Pool
  readonly store: AuthStore
  /** A fresh app with the real store and the real argon2id behind a spy. */
  readonly app: (options?: HarnessAppOptions) => { app: Hono; hasher: SpyHasher }
  readonly close: () => Promise<void>
}

export interface HarnessAppOptions {
  readonly logger?: Logger
  readonly store?: AuthStore
  readonly auth?: Partial<AuthDeps>
}

export async function createDbHarness(): Promise<DbHarness> {
  const db = await createScratchDatabase()
  const pool = new pg.Pool({ ...db.appConfig, max: 10, statement_timeout: 5000 })
  const store = createPgAuthStore(pool)
  return {
    db,
    pool,
    store,
    app: (options = {}) => {
      const hasher = spyHasher(argon2idHasher)
      const app = createApp({
        probe: () => Promise.resolve(true),
        probeTimeoutMs: 1000,
        logger: options.logger ?? silentLogger,
        now: () => new Date(),
        auth: {
          store: options.store ?? store,
          passwords: createPasswords({ hasher, concurrency: 2 }),
          appOrigin: TEST_ORIGIN,
          secret: TEST_SECRET,
          trustProxy: false,
          registrationEnabled: true,
          ...options.auth,
        },
      })
      return { app, hasher }
    },
    close: async () => {
      await pool.end()
      await db.drop()
    },
  }
}

/** A made-up client address, different every call, so tests do not share throttle counters. */
export const randomPeer = (): string =>
  `198.18.${String(randomBytes(1)[0])}.${String(randomBytes(1)[0])}`

/** A unique made-up address. */
export const uniqueEmail = (label = 'kisi'): string =>
  `${label}.${randomBytes(4).toString('hex')}@example.test`
