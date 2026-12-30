// The real API on a scratch database (@qualitek/db/testing): created and migrated per test file,
// connected as the application role, dropped afterwards. The developer's database is untouched.
import { randomBytes } from 'node:crypto'
import { createKysely, runInProjectScope, type Database, type Kysely } from '@qualitek/db/query'
import { createScratchDatabase, type ScratchDatabase } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import type pg from 'pg'
import { createApp, type PackagesDeps, type ProjectsDeps } from '../app.ts'
import { createPgAuthStore, type AuthStore } from '../auth/auth-store.ts'
import { argon2idHasher, createPasswords } from '../auth/password.ts'
import type { AuthDeps } from '../auth/routes.ts'
import { createDatabase, DEFAULT_POOL_OPTIONS, type PoolOptions } from '../database.ts'
import type { Logger } from '../logger.ts'
import { createPgPeopleStore, type PeopleStore } from '../people/people-store.ts'
import type { ChangeSlots } from '../projects/change-slots.ts'
import type { ScopeRunner } from '../projects/project-route.ts'
import { createPgProjectStore, type ProjectStore } from '../projects/project-store.ts'
import { TEST_ORIGIN, TEST_SECRET, silentLogger, spyHasher, type SpyHasher } from './fakes.ts'
import { testPackagesDeps } from './packages.ts'

export interface DbHarness {
  readonly db: ScratchDatabase
  /** The application role's pool, built by createDatabase as main.ts builds it. */
  readonly pool: pg.Pool
  readonly kysely: Kysely<Database>
  readonly store: AuthStore
  readonly projectStore: ProjectStore
  readonly peopleStore: PeopleStore
  /** runInProjectScope on this harness's Kysely instance, as main.ts binds it. */
  readonly runScope: ScopeRunner
  /** A fresh app with the real stores and the real argon2id behind a spy. */
  readonly app: (options?: HarnessAppOptions) => { app: Hono; hasher: SpyHasher }
  /** Another pool on the same scratch database (closed by close()). */
  readonly extraPool: (options?: Partial<PoolOptions>) => pg.Pool
  readonly close: () => Promise<void>
}

export interface HarnessAppOptions {
  readonly logger?: Logger
  readonly store?: AuthStore
  readonly auth?: Partial<AuthDeps>
  readonly projects?: Partial<ProjectsDeps>
  readonly people?: Partial<PeopleStore>
  /** The small made-up catalog unless a test gives another one. */
  readonly packages?: PackagesDeps
  readonly changes?: ChangeSlots
}

/** `scratch`: a migrated database that is there already (bench/records/http.ts); close() drops it as well. */
export async function createDbHarness(scratch?: ScratchDatabase): Promise<DbHarness> {
  const db = scratch ?? (await createScratchDatabase())
  const pools: pg.Pool[] = []
  const extraPool = (options: Partial<PoolOptions> = {}): pg.Pool => {
    const { pool } = createDatabase(db.appConfig, silentLogger, {
      ...DEFAULT_POOL_OPTIONS,
      ...options,
    })
    pools.push(pool)
    return pool
  }
  const pool = extraPool()
  const kysely = createKysely(pool)
  const store = createPgAuthStore(pool)
  const projectStore = createPgProjectStore(pool)
  const peopleStore = createPgPeopleStore(pool)
  const runScope: ScopeRunner = (request, fn) => runInProjectScope(kysely, request, fn)
  return {
    db,
    pool,
    kysely,
    store,
    projectStore,
    peopleStore,
    runScope,
    extraPool,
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
        projects: { store: projectStore, runScope, sample: null, ...options.projects },
        people: { ...peopleStore, ...options.people },
        packages: options.packages ?? testPackagesDeps(),
        ...(options.changes === undefined ? {} : { changes: options.changes }),
      })
      return { app, hasher }
    },
    close: async () => {
      for (const p of pools) await p.end()
      await db.drop()
    },
  }
}

let peers = 0
/** A made-up client address, different every call, so tests do not share throttle counters. */
export const nextPeer = (): string => {
  // Counted, not drawn: of 65,536 addresses two draws met now and then, and shared their counters.
  const next = peers++
  if (next > 0xffff) throw new Error('no address is left in 198.18.0.0/16')
  return `198.18.${String(next >> 8)}.${String(next & 0xff)}`
}

/** A unique made-up address. */
export const uniqueEmail = (label = 'kisi'): string =>
  `${label}.${randomBytes(4).toString('hex')}@example.test`
